import { db } from "@nonete/db"
import {
  type OpenApi,
  type OpenApiCredential,
  openApi,
  openApiCredential,
  openApiDocument,
} from "@nonete/db/schema"
import { and, eq } from "drizzle-orm"
import type { z } from "zod"
import { errors } from "#errors"
import { toIso, toIsoOrNull } from "#shared/dates"
import { assertFound } from "#shared/not-found"
import {
  organizationsOf,
  type SharedOrganization,
} from "#shared/organization-shares"
import {
  apiStatusOf,
  assertSharedApiNameFree,
  credentialOf,
  type SharedApi,
  sharedApiAddress,
} from "#v1/openapi/access"
import {
  type ApiCredentialSecret,
  applicationOf,
  type CredentialApplication,
  type CredentialKind,
  type CredentialPart,
  columnsOf,
  decryptApiCredential,
  encryptApiCredential,
  isCredentialKind,
  partKeyOf,
} from "#v1/openapi/credential"
import {
  DEFAULT_DOWNLOAD_OPTIONS,
  type DownloadOptions,
  downloadDocument,
  effectiveBaseUrl,
  type ReadDocument,
  readDocument,
  sameOrigin,
  storableText,
} from "#v1/openapi/document"
import {
  MAX_DOCUMENT_BYTES,
  ONE_SOURCE,
  type openApiInput,
} from "#v1/openapi/input"
import { documentTags } from "#v1/openapi/operations"
import type { openApiOutput } from "#v1/openapi/output"

// Writing the caller's own APIs, each with its own credential, for the
// procedures (`handler.ts`) and the MCP's `api_save` and `api_delete`
// (`executor.ts`) alike: every write filters
// by owner, so another user's API reads as not found, and a member of an
// organization one is shared with only lists it, reads its operations and
// calls it from the MCP. A document comes from a URL or is written here.
// Saving reads it first (downloading it, with a URL), so one that can't be
// read is refused before anything is stored; refreshing a downloaded one
// keeps the stored document when the download fails. The
// credential's token, value or password goes in encrypted and never comes
// out.

type ApiOutput = z.infer<typeof openApiOutput.api>
type SharedApiOutput = z.infer<typeof openApiOutput.sharedApi>
export type UpdateInput = z.infer<typeof openApiInput.update>
type CredentialUpdate = NonNullable<UpdateInput["credential"]>

const NOT_FOUND = "API no encontrada"
const DUPLICATE_NAME = "Ya tienes una API con ese nombre"
const NO_BASE_URL =
  "El documento no declara ningún servidor: escribe la URL base de la API"
const NO_ABSOLUTE_SERVER =
  "El documento no declara ningún servidor con la dirección completa: escribe la URL base de la API"
const TOO_LARGE = "El documento ocupa más de 10 MB"
const NOT_DOWNLOADED =
  "Esta API no tiene URL de la que descargar el documento: edítalo"
const DOWNLOADED =
  "El documento de esta API se descarga de su URL: no hay uno escrito aquí"
const NO_SOURCE = "Da la URL del documento OpenAPI o el documento"

function kindOf(kind: string): CredentialKind {
  if (isCredentialKind(kind)) return kind
  return "bearer"
}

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
  return {
    kind: kindOf(credential.kind),
    headerName: credential.headerName,
    paramName: credential.paramName,
    username: credential.username,
    parts: credential.parts,
  }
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

function storedSecret(
  credential: OpenApiCredential | null
): ApiCredentialSecret | null {
  if (credential === null) return null
  return decryptApiCredential(credential)
}

/** The update's part, else the stored one, else a refusal saying which. */
function partOf(
  written: string | undefined,
  stored: string | null,
  message: string
): string {
  if (written !== undefined) return written
  if (stored !== null) return stored
  throw errors.BAD_REQUEST({ message })
}

/** The stored secret part of a credential of `kind`, if it is one. */
function storedSecretText(
  stored: ApiCredentialSecret | null,
  kind: CredentialKind
): string | null {
  if (stored === null || stored.kind !== kind) return null
  if (stored.kind === "bearer") return stored.token
  if (stored.kind === "basic") return stored.password
  if (stored.kind === "custom") return null
  return stored.value
}

type PartUpdate = Extract<CredentialUpdate, { kind: "custom" }>["parts"][number]

/**
 * The parts after an update: each written value replaces the stored one, a
 * part without a value keeps the stored value of the part with the same
 * location and name, and a part with neither is refused.
 */
function mergedParts(
  parts: PartUpdate[],
  stored: ApiCredentialSecret | null
): CredentialPart[] {
  const values = new Map<string, string>()
  if (stored !== null && stored.kind === "custom") {
    for (const part of stored.parts) values.set(partKeyOf(part), part.value)
  }
  return parts.map((part) => ({
    location: part.location,
    name: part.name,
    value: partOf(
      part.value,
      values.get(partKeyOf(part)) ?? null,
      `Escribe el valor de ${part.name}: no hay uno guardado`
    ),
  }))
}

/** A plain column of the stored credential, kept only within its kind. */
function storedColumn(
  current: OpenApiCredential | null,
  kind: CredentialKind,
  column: "headerName" | "paramName" | "username"
): string | null {
  if (current === null || current.kind !== kind) return null
  return current[column]
}

/**
 * The credential after an update: what the update writes replaces the
 * stored part, what it leaves out keeps it, and a new or changed kind needs
 * it all.
 */
function mergedSecret(
  update: CredentialUpdate,
  current: OpenApiCredential | null
): ApiCredentialSecret {
  if (update.kind === "custom") {
    return {
      kind: "custom",
      parts: mergedParts(update.parts, storedSecret(current)),
    }
  }
  const stored = storedSecretText(storedSecret(current), update.kind)
  if (update.kind === "bearer") {
    return {
      kind: "bearer",
      token: partOf(
        update.token,
        stored,
        "Escribe el token: no hay uno guardado"
      ),
    }
  }
  if (update.kind === "basic") {
    return {
      kind: "basic",
      username: partOf(
        update.username,
        storedColumn(current, "basic", "username"),
        "Escribe el usuario"
      ),
      password: partOf(
        update.password,
        stored,
        "Escribe la contraseña: no hay una guardada"
      ),
    }
  }
  const value = partOf(
    update.value,
    stored,
    "Escribe el valor: no hay uno guardado"
  )
  if (update.kind === "header") {
    return {
      kind: "header",
      headerName: partOf(
        update.headerName,
        storedColumn(current, "header", "headerName"),
        "Escribe el nombre de la cabecera"
      ),
      value,
    }
  }
  return {
    kind: "query",
    paramName: partOf(
      update.paramName,
      storedColumn(current, "query", "paramName"),
      "Escribe el nombre del parámetro"
    ),
    value,
  }
}

/**
 * How the download carries `secret`: only to the API's own origin, and only
 * when that origin is known before reading the document.
 */
function downloadCredential(
  specUrl: string,
  knownBaseUrl: string | null,
  secret: ApiCredentialSecret | null,
  label: string
): CredentialApplication | null {
  if (secret === null || knownBaseUrl === null) return null
  if (!sameOrigin(specUrl, knownBaseUrl)) return null
  return applicationOf(secret, label)
}

type Fetched = { ok: true; read: ReadDocument } | { ok: false; message: string }

/** Why a download was refused, with a hint when the credential stayed home. */
function refusalOf(
  message: string,
  status: number | null,
  credentialHeld: boolean
): string {
  if (!credentialHeld || (status !== 401 && status !== 403)) return message
  return `${message}. Si el documento necesita la credencial, escribe la URL base de la API: la credencial solo se envía a su mismo origen`
}

type DocumentSource = {
  specUrl: string
  knownBaseUrl: string | null
  secret: ApiCredentialSecret | null
  name: string
  /** Whether the API accepts a certificate that can't be verified. */
  unverified: boolean
}

/** Downloads and reads the document at `source.specUrl`. */
async function fetchDocument(
  source: DocumentSource,
  options: DownloadOptions
): Promise<Fetched> {
  const application = downloadCredential(
    source.specUrl,
    source.knownBaseUrl,
    source.secret,
    source.name
  )
  const downloaded = await downloadDocument(source.specUrl, application, {
    ...options,
    unverified: source.unverified,
  })
  if (!downloaded.ok) {
    const held = source.secret !== null && application === null
    return {
      ok: false,
      message: refusalOf(downloaded.message, downloaded.status, held),
    }
  }
  return readDocument(downloaded.text, source.specUrl)
}

/** The read document, or a refusal saying why it couldn't be stored. */
function storedDocument(
  fetched: Fetched,
  baseUrl: string | null,
  noServer: string = NO_BASE_URL
) {
  if (!fetched.ok) throw errors.BAD_REQUEST({ message: fetched.message })
  if (baseUrl === null && fetched.read.serverUrl === null) {
    throw errors.BAD_REQUEST({ message: noServer })
  }
  return fetched.read
}

/** A written document as stored: the text, and what reading it gives. */
function writtenDocument(document: string, baseUrl: string | null) {
  if (Buffer.byteLength(document) > MAX_DOCUMENT_BYTES) {
    throw errors.BAD_REQUEST({ message: TOO_LARGE })
  }
  const text = storableText(document)
  const read = storedDocument(
    readDocument(text, null),
    baseUrl,
    NO_ABSOLUTE_SERVER
  )
  return { read, text }
}

function documentColumns(read: ReadDocument) {
  return {
    document: read.document,
    title: read.title,
    version: read.version,
    serverUrl: read.serverUrl,
    operationCount: read.operationCount,
    fetchedAt: new Date(),
    fetchError: null,
    fetchErrorAt: null,
  }
}

/** The base URL an update leaves. */
function baseUrlAfter(
  update: string | null | undefined,
  current: OpenApi
): string | null {
  if (update !== undefined) return update
  return current.baseUrl
}

/** Whether the API accepts an unverified certificate after an update. */
function selfSignedAfter(
  update: boolean | undefined,
  current: OpenApi
): boolean {
  if (update !== undefined) return update
  return current.allowSelfSigned
}

/** What an update does with the credential, decided before writing. */
type CredentialChange =
  | { kind: "keep"; secret: ApiCredentialSecret | null }
  | { kind: "remove" }
  | { kind: "write"; secret: ApiCredentialSecret }

function credentialChangeOf(
  update: CredentialUpdate | null | undefined,
  current: OpenApiCredential | null
): CredentialChange {
  if (update === undefined) {
    return { kind: "keep", secret: storedSecret(current) }
  }
  if (update === null) return { kind: "remove" }
  return { kind: "write", secret: mergedSecret(update, current) }
}

function secretAfter(change: CredentialChange): ApiCredentialSecret | null {
  if (change.kind === "remove") return null
  return change.secret
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

function writtenCredential(
  row: OpenApiCredential | undefined
): OpenApiCredential {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({
    message: "API credential write returned no row",
  })
}

function writtenRow(row: OpenApi | undefined): OpenApi {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({ message: "API write returned no row" })
}

async function insertCredential(
  tx: Tx,
  api: OpenApi,
  secret: ApiCredentialSecret
): Promise<OpenApiCredential> {
  // Generated here so the ciphertext can be bound to the row's id.
  const id = crypto.randomUUID()
  const [row] = await tx
    .insert(openApiCredential)
    .values({
      id,
      apiId: api.id,
      userId: api.userId,
      ...columnsOf(secret),
      ciphertext: encryptApiCredential(secret, { id, userId: api.userId }),
    })
    .returning()
  return writtenCredential(row)
}

/** Writes `change` for the API `api` inside `tx`. */
async function writeCredential(
  tx: Tx,
  api: OpenApi,
  current: OpenApiCredential | null,
  change: CredentialChange
): Promise<OpenApiCredential | null> {
  if (change.kind === "keep") return current
  if (change.kind === "remove") {
    await tx
      .delete(openApiCredential)
      .where(eq(openApiCredential.apiId, api.id))
    return null
  }
  if (current === null) return insertCredential(tx, api, change.secret)
  const [row] = await tx
    .update(openApiCredential)
    .set({
      ...columnsOf(change.secret),
      ciphertext: encryptApiCredential(change.secret, current),
    })
    .where(eq(openApiCredential.id, current.id))
    .returning()
  return writtenCredential(row)
}

/**
 * What an update writes of the document: the API's columns, and its written
 * text: kept as it is, removed, or replaced.
 */
type DocumentChange = {
  columns: Partial<
    ReturnType<typeof documentColumns> & { specUrl: string | null }
  >
  text: { kind: "keep" } | { kind: "remove" } | { kind: "write"; text: string }
}

/**
 * The document an update writes: a new one when one was written or the spec
 * URL changed, else none, after checking the API still has a base URL.
 */
async function documentAfter(
  input: UpdateInput,
  current: OpenApi,
  secret: ApiCredentialSecret | null,
  options: DownloadOptions
): Promise<DocumentChange> {
  const baseUrl = baseUrlAfter(input.baseUrl, current)
  if (input.document !== undefined) {
    const written = writtenDocument(input.document, baseUrl)
    return {
      columns: { ...documentColumns(written.read), specUrl: null },
      text: { kind: "write", text: written.text },
    }
  }
  const specUrl = input.specUrl
  if (specUrl === undefined || specUrl === current.specUrl) {
    if (baseUrl === null && current.serverUrl === null) {
      throw errors.BAD_REQUEST({ message: NO_BASE_URL })
    }
    return { columns: {}, text: { kind: "keep" } }
  }
  const fetched = await fetchDocument(
    {
      specUrl,
      knownBaseUrl: effectiveBaseUrl({ baseUrl, serverUrl: current.serverUrl }),
      secret,
      name: current.name,
      unverified: selfSignedAfter(input.allowSelfSigned, current),
    },
    options
  )
  return {
    columns: {
      ...documentColumns(storedDocument(fetched, baseUrl)),
      specUrl,
    },
    text: { kind: "remove" },
  }
}

/** Writes `change` to the written text of the API `apiId` inside `tx`. */
async function writeText(
  tx: Tx,
  apiId: string,
  change: DocumentChange["text"]
): Promise<void> {
  if (change.kind === "keep") return
  if (change.kind === "remove") {
    await tx.delete(openApiDocument).where(eq(openApiDocument.apiId, apiId))
    return
  }
  await tx
    .insert(openApiDocument)
    .values({ apiId, text: change.text })
    .onConflictDoUpdate({
      target: openApiDocument.apiId,
      set: { text: change.text, updatedAt: new Date() },
    })
}

/**
 * What a refresh writes: the new document with the read tags it still has,
 * or the failure beside the old.
 */
function refreshedColumns(fetched: Fetched, current: OpenApi) {
  if (!fetched.ok) {
    return { fetchError: fetched.message, fetchErrorAt: new Date() }
  }
  if (current.baseUrl === null && fetched.read.serverUrl === null) {
    return { fetchError: NO_BASE_URL, fetchErrorAt: new Date() }
  }
  return {
    ...documentColumns(fetched.read),
    readTags: keptReadTags(current.readTags, fetched.read.document),
  }
}

/** Refuses `readTags` that no operation of `document` has. */
function checkedReadTags(
  readTags: string[],
  document: ReadDocument["document"]
): string[] {
  const known = documentTags(document)
  const unknown = readTags.filter((tag) => !known.includes(tag))
  if (unknown.length === 0) return readTags
  throw errors.BAD_REQUEST({
    message: `El documento no tiene ninguna operación con la etiqueta ${unknown.join(", ")}`,
  })
}

/** The read tags of `current` that `document` still has. */
function keptReadTags(
  current: string[],
  document: ReadDocument["document"]
): string[] {
  const known = documentTags(document)
  return current.filter((tag) => known.includes(tag))
}

/**
 * The read tags an update writes: the written ones, checked against the
 * document the API ends with; else, with a new document, the stored ones it
 * still has; else none.
 */
function readTagsAfter(
  input: UpdateInput,
  current: OpenApi,
  document: ReadDocument["document"] | undefined
) {
  const endDocument = document ?? current.document
  if (input.readTags !== undefined) {
    return { readTags: checkedReadTags(input.readTags, endDocument) }
  }
  if (document === undefined) return {}
  return { readTags: keptReadTags(current.readTags, document) }
}

/** A new API's document: the written one, or the one at its URL. */
async function newDocument(
  input: z.infer<typeof openApiInput.create>,
  options: DownloadOptions
) {
  if (input.document !== undefined) {
    const written = writtenDocument(input.document, input.baseUrl)
    return { ...written, specUrl: null }
  }
  const specUrl = input.specUrl
  if (specUrl === undefined) {
    throw errors.BAD_REQUEST({ message: NO_SOURCE })
  }
  const fetched = await fetchDocument(
    {
      specUrl,
      knownBaseUrl: input.baseUrl,
      secret: input.credential,
      name: input.name,
      unverified: input.allowSelfSigned,
    },
    options
  )
  return {
    read: storedDocument(fetched, input.baseUrl),
    text: null,
    specUrl,
  }
}

export async function createApi(
  userId: string,
  input: z.infer<typeof openApiInput.create>,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
) {
  await assertNameFree(userId, input.name, null)
  const secret = input.credential
  const { read, text, specUrl } = await newDocument(input, options)
  return await db.transaction(async (tx) => {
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
  return await db.transaction(async (tx) => {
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
  return toApi(
    writtenRow(row),
    current.credential,
    organizationsOf(current.shares)
  )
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
  const [row] = await db
    .delete(openApi)
    .where(and(eq(openApi.id, input.id), eq(openApi.userId, userId)))
    .returning({ id: openApi.id })
  const deleted = assertFound(row, NOT_FOUND)
  return { id: deleted.id, success: true }
}

/** A new API's whole credential: every part of its kind must be given. */
function newCredentialOf(
  credential: CredentialUpdate | null | undefined
): ApiCredentialSecret | null {
  if (credential === undefined || credential === null) return null
  return mergedSecret(credential, null)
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
