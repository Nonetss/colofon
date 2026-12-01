import { db } from "@nonete/db"
import {
  type OpenApi,
  type OpenApiCredential,
  openApi,
} from "@nonete/db/schema"
import { and, eq } from "drizzle-orm"
import type { z } from "zod"
import { errors } from "#errors"
import {
  organizationsOf,
  type SharedOrganization,
} from "#shared/organizations/shares"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { assertFound } from "#shared/procedures/not-found"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import {
  credentialChangeOf,
  insertCredential,
  kindOf,
  newCredentialOf,
  secretAfter,
  storedSecret,
  writeCredential,
} from "#v1/openapi/credential/stored"
import {
  DEFAULT_DOWNLOAD_OPTIONS,
  type DownloadOptions,
  effectiveBaseUrl,
} from "#v1/openapi/document/read"
import {
  checkedReadTags,
  DOWNLOADED,
  documentAfter,
  documentColumns,
  fetchDocument,
  NOT_DOWNLOADED,
  newDocument,
  readTagsAfter,
  refreshedColumns,
  writeText,
} from "#v1/openapi/document/stored"
import { ONE_SOURCE, type openApiInput } from "#v1/openapi/input"
import type { openApiOutput } from "#v1/openapi/output"
import {
  apiStatusOf,
  assertSharedApiNameFree,
  credentialOf,
  type SharedApi,
  sharedApiAddress,
} from "#v1/openapi/store/access"

// Writing the caller's own APIs, each with its own credential, for the
// procedures (`handler.ts`) and the MCP's `api_save` and `api_delete`
// (`mcp/executor.ts`) alike: every write filters
// by owner, so another user's API reads as not found, and a member of an
// organization one is shared with only lists it, reads its operations and
// calls it from the MCP. A document comes from a URL or is written here.
// Saving reads it first (downloading it, with a URL), so one that can't be
// read is refused before anything is stored; refreshing a downloaded one
// keeps the stored document when the download fails. The
// credential's token, value or password goes in encrypted and never comes
// out. Every write that succeeds is pushed to the open pages of everyone
// who sees the API.

type ApiOutput = z.infer<typeof openApiOutput.api>

type SharedApiOutput = z.infer<typeof openApiOutput.sharedApi>

export type UpdateInput = z.infer<typeof openApiInput.update>

const NOT_FOUND = "API no encontrada"

const DUPLICATE_NAME = "Ya tienes una API con ese nombre"

/** What both lists show of an API. */
function apiFields(row: OpenApi, credential: OpenApiCredential | null) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    effectiveBaseUrl: effectiveBaseUrl(row),
    title: row.title,
    version: row.version,
    operationCount: row.operationCount,
    fetchedAt: toIso(row.fetchedAt),
    hasCredential: credential !== null,
    allowWrite: row.allowWrite,
    allowSelfSigned: row.allowSelfSigned,
    readTags: row.readTags,
    status: apiStatusOf(credential),
    lastUsedAt: toIsoOrNull(row.lastUsedAt),
  }
}

/** Where a credential goes: never its secret part. */
function credentialPlace(credential: OpenApiCredential | null) {
  if (credential === null) return null
  const kind = kindOf(credential.kind)
  const place = {
    kind,
    headerName: credential.headerName,
    paramName: credential.paramName,
    username: credential.username,
    parts: credential.parts,
    clientId: null,
    tokenUrl: credential.tokenUrl,
    scope: credential.scope,
    clientAuth: credential.clientAuth,
  }
  // The `username` column holds an `oauth2` credential's client id.
  if (kind !== "oauth2") return place
  return { ...place, username: null, clientId: credential.username }
}

export function toApi(
  row: OpenApi,
  credential: OpenApiCredential | null,
  organizations: SharedOrganization[]
): ApiOutput {
  return {
    ...apiFields(row, credential),
    specUrl: row.specUrl,
    baseUrl: row.baseUrl,
    fetchError: row.fetchError,
    fetchErrorAt: toIsoOrNull(row.fetchErrorAt),
    credential: credentialPlace(credential),
    organizations,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

export function toSharedApi(
  shared: SharedApi,
  byApi: Map<string, OpenApiCredential>
): SharedApiOutput {
  return {
    ...apiFields(shared.api, credentialOf(byApi, shared.api.id)),
    organization: shared.organization,
    ownerName: shared.ownerName,
    address: sharedApiAddress(shared),
  }
}

/** One of `userId`'s APIs, with its credential and its shares. */
export async function findOwned(userId: string, id: string) {
  const row = await db.query.openApi.findFirst({
    where: { id, userId },
    with: { credential: true, shares: { with: { organization: true } } },
  })
  return assertFound(row, NOT_FOUND)
}

async function assertNameFree(
  userId: string,
  name: string,
  exceptId: string | null
): Promise<void> {
  const [existing] = await db
    .select({ id: openApi.id })
    .from(openApi)
    .where(and(eq(openApi.userId, userId), eq(openApi.name, name)))
  if (existing && existing.id !== exceptId) {
    throw errors.CONFLICT({ message: DUPLICATE_NAME })
  }
}

/** The live target of `userId`'s API `id`. */
export function apiTarget(userId: string, id: string): LiveTarget {
  return { kind: "api", id, ownerId: userId }
}

/**
 * Tells the API's owner and the members of its organizations, plus `users`
 * (who saw it before the write), that their APIs changed.
 */
export function publishApiChange(
  userId: string,
  id: string,
  users?: string[]
): void {
  liveNotifier().publish({
    users,
    targets: [apiTarget(userId, id)],
    topics: ["apis"],
  })
}

function writtenRow(row: OpenApi | undefined): OpenApi {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({ message: "API write returned no row" })
}

export async function createApi(
  userId: string,
  input: z.infer<typeof openApiInput.create>,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
) {
  await assertNameFree(userId, input.name, null)
  const secret = input.credential
  const { read, text, specUrl } = await newDocument(input, options)
  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(openApi)
      .values({
        userId,
        name: input.name,
        description: input.description,
        specUrl,
        baseUrl: input.baseUrl,
        allowWrite: input.allowWrite,
        allowSelfSigned: input.allowSelfSigned,
        readTags: checkedReadTags(input.readTags, read.document),
        ...documentColumns(read),
      })
      .returning()
    const api = writtenRow(row)
    if (text !== null) await writeText(tx, api.id, { kind: "write", text })
    if (secret === null) return toApi(api, null, [])
    return toApi(api, await insertCredential(tx, api, secret), [])
  })
  publishApiChange(userId, created.id)
  return created
}

export async function updateApi(
  userId: string,
  input: UpdateInput,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
) {
  const current = await findOwned(userId, input.id)
  const organizations = organizationsOf(current.shares)
  if (input.name !== undefined && input.name !== current.name) {
    await assertNameFree(userId, input.name, current.id)
    await assertSharedApiNameFree(
      input.name,
      organizations.map((each) => each.id),
      current.id
    )
  }
  const change = credentialChangeOf(input.credential, current.credential)
  const fetched = await documentAfter(
    input,
    current,
    secretAfter(change),
    options
  )
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(openApi)
      .set({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.description !== undefined && {
          description: input.description,
        }),
        ...(input.baseUrl !== undefined && { baseUrl: input.baseUrl }),
        ...(input.allowWrite !== undefined && {
          allowWrite: input.allowWrite,
        }),
        ...(input.allowSelfSigned !== undefined && {
          allowSelfSigned: input.allowSelfSigned,
        }),
        ...readTagsAfter(input, current, fetched.columns.document),
        ...fetched.columns,
        // Always written, so an update that only changes the credential
        // still has a value to set.
        updatedAt: new Date(),
      })
      .where(and(eq(openApi.id, current.id), eq(openApi.userId, userId)))
      .returning()
    const api = writtenRow(row)
    await writeText(tx, api.id, fetched.text)
    const credential = await writeCredential(
      tx,
      api,
      current.credential,
      change
    )
    return toApi(api, credential, organizations)
  })
  publishApiChange(userId, updated.id)
  return updated
}

export async function refreshApi(
  userId: string,
  input: z.infer<typeof openApiInput.refresh>,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
) {
  const current = await findOwned(userId, input.id)
  if (current.specUrl === null) {
    throw errors.CONFLICT({ message: NOT_DOWNLOADED })
  }
  const fetched = await fetchDocument(
    {
      specUrl: current.specUrl,
      knownBaseUrl: effectiveBaseUrl(current),
      secret: storedSecret(current.credential),
      name: current.name,
      unverified: current.allowSelfSigned,
    },
    options
  )
  const [row] = await db
    .update(openApi)
    .set(refreshedColumns(fetched, current))
    .where(and(eq(openApi.id, current.id), eq(openApi.userId, userId)))
    .returning()
  const refreshed = toApi(
    writtenRow(row),
    current.credential,
    organizationsOf(current.shares)
  )
  publishApiChange(userId, refreshed.id)
  return refreshed
}

/** The text of one of `userId`'s written documents. */
export async function documentOfApi(userId: string, id: string) {
  const row = await db.query.openApi.findFirst({
    where: { id, userId },
    with: { writtenDocument: true },
  })
  const current = assertFound(row, NOT_FOUND)
  if (current.specUrl !== null) {
    throw errors.CONFLICT({ message: DOWNLOADED })
  }
  const written = assertFound(current.writtenDocument, NOT_FOUND)
  return { text: written.text }
}

export async function deleteApi(
  userId: string,
  input: z.infer<typeof openApiInput.delete>
) {
  // Its shares go with it: who saw it is read first.
  const before = await liveNotifier().audience([apiTarget(userId, input.id)])
  const [row] = await db
    .delete(openApi)
    .where(and(eq(openApi.id, input.id), eq(openApi.userId, userId)))
    .returning({ id: openApi.id })
  const deleted = assertFound(row, NOT_FOUND)
  liveNotifier().publish({ users: [userId, ...before], topics: ["apis"] })
  return { id: deleted.id, success: true }
}

/** The fields `api_save` may write; creating needs a document or its URL. */
export type SaveApiInput = Omit<UpdateInput, "id" | "name"> & { name: string }

/**
 * Creates the caller's API `name`, or updates it when they already have
 * one: what `input` leaves out is kept, as `updateApi` does.
 */
export async function saveApiByName(
  userId: string,
  input: SaveApiInput,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
) {
  // The procedures' schemas refuse this; `api_save` comes straight here.
  if (input.specUrl !== undefined && input.document !== undefined) {
    throw errors.BAD_REQUEST({ message: ONE_SOURCE })
  }
  const existing = await db.query.openApi.findFirst({
    where: { userId, name: input.name },
  })
  if (existing !== undefined) {
    const { name: _name, ...changes } = input
    return {
      created: false,
      api: await updateApi(userId, { ...changes, id: existing.id }, options),
    }
  }
  if (input.specUrl === undefined && input.document === undefined) {
    throw errors.BAD_REQUEST({
      message: `No tienes ninguna API llamada ${input.name}: para crearla, da la URL de su documento OpenAPI (specUrl) o el documento (document)`,
    })
  }
  const api = await createApi(
    userId,
    {
      name: input.name,
      description: input.description ?? null,
      specUrl: input.specUrl,
      document: input.document,
      baseUrl: input.baseUrl ?? null,
      credential: newCredentialOf(input.credential),
      allowWrite: input.allowWrite ?? false,
      allowSelfSigned: input.allowSelfSigned ?? false,
      readTags: input.readTags ?? [],
    },
    options
  )
  return { created: true, api }
}

/** The caller's API `name`, or the refusal saying they have none. */
export async function ownedApiByName(userId: string, name: string) {
  const existing = await db.query.openApi.findFirst({ where: { userId, name } })
  return assertFound(existing, `No tienes ninguna API llamada ${name}`)
}

/** Deletes the caller's API `name`, with its credential and shares. */
export async function deleteApiByName(userId: string, name: string) {
  const found = await ownedApiByName(userId, name)
  return await deleteApi(userId, { id: found.id })
}
