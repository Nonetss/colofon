import { db } from "@nonete/db"
import {
  member,
  type OpenApi,
  type OpenApiCredential,
  openApi,
  openApiCredential,
  openApiShare,
  organization,
  user,
} from "@nonete/db/schema"
import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import {
  notOwnedBy,
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import { asViewer, type Viewer } from "#shared/api-keys/request"
import {
  type SharedOrganization,
  sharedAddress,
} from "#shared/organizations/shares"
import { decryptApiCredential } from "#v1/openapi/credential/secret"

// Who may use which API. An API carries its own credential, if any, and
// other users reach it only when its owner shares it with one of their
// organizations, while both still belong to it, calling it
// `<organization>/<api>` with that credential, never seeing it.

export type ApiStatus = "usable" | "credential-unreadable"

/** An API with its credential row, or `null` when it needs none. */
export type ApiWithCredential = {
  api: OpenApi
  credential: OpenApiCredential | null
}

/** Throws unless APIs are configured on this server (they need the key). */
export function assertOpenApiEnabled(): void {
  if (secretsEnabled()) return
  throw errors.SERVICE_UNAVAILABLE({
    message: "Las APIs no están configuradas en este servidor",
  })
}

/** Whether an API can be called: its credential, if any, must decrypt. */
export function apiStatusOf(credential: OpenApiCredential | null): ApiStatus {
  if (credential === null) return "usable"
  if (decryptApiCredential(credential) === null) return "credential-unreadable"
  return "usable"
}

/** The credential rows of `apiIds`, by API id. */
export async function credentialsOfApis(
  apiIds: string[]
): Promise<Map<string, OpenApiCredential>> {
  const byApi = new Map<string, OpenApiCredential>()
  if (apiIds.length === 0) return byApi
  const rows = await db
    .select()
    .from(openApiCredential)
    .where(inArray(openApiCredential.apiId, apiIds))
  for (const row of rows) byApi.set(row.apiId, row)
  return byApi
}

/** `api`'s credential among `byApi`, or `null` when it has none. */
export function credentialOf(
  byApi: Map<string, OpenApiCredential>,
  apiId: string
): OpenApiCredential | null {
  const credential = byApi.get(apiId)
  if (credential === undefined) return null
  return credential
}

/** An API of another user's that reaches a user through an organization. */
export type SharedApi = {
  api: OpenApi
  organization: SharedOrganization
  ownerName: string
}

/** How a shared API is called: `<organization>/<api>`. */
export function sharedApiAddress(shared: {
  organization: { slug: string }
  api: { name: string }
}): string {
  return sharedAddress(shared.organization.slug, shared.api.name)
}

const ownerMembership = alias(member, "open_api_owner_member")

/**
 * The APIs shared with the viewer, once per organization they come through,
 * by organization slug and name. The user's own are among them only for a
 * key that leaves personal resources out. A bare user id reads with no key.
 */
export async function sharedApisOf(
  viewerOrUserId: Viewer | string
): Promise<SharedApi[]> {
  const viewer = asViewer(viewerOrUserId)
  if (reachesNoOrganization(viewer)) return []
  return await db
    .select({
      api: openApi,
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      ownerName: user.name,
    })
    .from(openApiShare)
    .innerJoin(member, viewerMembership(viewer, openApiShare.organizationId))
    .innerJoin(
      openApi,
      and(
        eq(openApi.id, openApiShare.apiId),
        notOwnedBy(viewer, openApi.userId)
      )
    )
    .innerJoin(
      ownerMembership,
      and(
        eq(ownerMembership.organizationId, openApiShare.organizationId),
        eq(ownerMembership.userId, openApi.userId)
      )
    )
    .innerJoin(organization, eq(organization.id, openApiShare.organizationId))
    .innerJoin(user, eq(user.id, openApi.userId))
    .orderBy(asc(organization.slug), asc(openApi.name))
}

/** An API a user may call, as they wrote it, with its credential. */
export type ResolvedApi = ApiWithCredential & { address: string }

async function withCredential(
  api: OpenApi,
  address: string
): Promise<ResolvedApi> {
  const byApi = await credentialsOfApis([api.id])
  return { api, address, credential: credentialOf(byApi, api.id) }
}

async function ownApiById(viewer: Viewer, id: string) {
  if (!viewer.personal) return undefined
  return await db.query.openApi.findFirst({
    where: { id, userId: viewer.userId },
  })
}

/**
 * The API `address` names for the viewer: one of their own by name, or
 * `<organization>/<api>` of a shared one. `null` when none. A bare user id
 * reads with no key.
 */
export async function resolveApi(
  viewerOrUserId: Viewer | string,
  address: string
): Promise<ResolvedApi | null> {
  const viewer = asViewer(viewerOrUserId)
  const { userId } = viewer
  if (!address.includes("/")) {
    if (!viewer.personal) return null
    const own = await db.query.openApi.findFirst({
      where: { userId, name: address },
    })
    if (own === undefined) return null
    return await withCredential(own, address)
  }
  const shared = await sharedApisOf(viewer)
  const match = shared.find((each) => sharedApiAddress(each) === address)
  if (match === undefined) return null
  return await withCredential(match.api, address)
}

/**
 * One API the viewer may use, by id: their own or one shared with them. A
 * bare user id reads with no key.
 */
export async function usableApiById(
  viewerOrUserId: Viewer | string,
  id: string
): Promise<OpenApi | null> {
  const viewer = asViewer(viewerOrUserId)
  const own = await ownApiById(viewer, id)
  if (own !== undefined) return own
  const shared = await sharedApisOf(viewer)
  const match = shared.find((each) => each.api.id === id)
  if (match === undefined) return null
  return match.api
}

/**
 * Throws `CONFLICT` when another API named `name` is already shared with
 * one of `organizationIds`: within an organization a shared API's name is
 * how its members' agents call it.
 */
export async function assertSharedApiNameFree(
  name: string,
  organizationIds: string[],
  apiId: string
): Promise<void> {
  if (organizationIds.length === 0) return
  const [taken] = await db
    .select({ organizationName: organization.name })
    .from(openApiShare)
    .innerJoin(openApi, eq(openApi.id, openApiShare.apiId))
    .innerJoin(organization, eq(organization.id, openApiShare.organizationId))
    .where(
      and(
        inArray(openApiShare.organizationId, organizationIds),
        eq(openApi.name, name),
        ne(openApi.id, apiId)
      )
    )
    .limit(1)
  if (taken === undefined) return
  throw errors.CONFLICT({
    message: `Ya hay una API llamada ${name} compartida con ${taken.organizationName}`,
  })
}
