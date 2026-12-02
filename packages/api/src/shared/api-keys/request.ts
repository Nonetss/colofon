import { db } from "@nonete/db"
import type { Context } from "#context"
import {
  type KeyPermission,
  type StoredScope,
  scopeAllows,
  scopeFromMetadata,
  unlimitedScope,
} from "#shared/api-keys/scope"
import { requireUserId } from "#shared/procedures/session"

// The API key a request came with, and what it lets the request reach.

/** The key a request came with: its id and its scope. */
export type RequestApiKey = { id: string; scope: StoredScope }

/**
 * Who reads a resource and through which organizations: the user, the
 * organizations a share may come through (`null` for every one the user
 * belongs to) and whether the user's own resources count.
 */
export type Viewer = {
  userId: string
  organizations: string[] | null
  personal: boolean
}

/**
 * The key `keyId` (the id Better Auth gives the session it builds for a key)
 * with its stored scope. A key that is no longer there reaches only the
 * site's documentation.
 */
export async function loadRequestApiKey(keyId: string): Promise<RequestApiKey> {
  const row = await db.query.apikey.findFirst({
    where: { id: keyId },
    columns: { id: true, metadata: true },
  })
  if (row === undefined) {
    return {
      id: keyId,
      scope: { organizations: [], personal: false, permissions: [] },
    }
  }
  return { id: row.id, scope: scopeFromMetadata(row.metadata) }
}

/** The scope a request acts within: its key's, or everything without one. */
export function scopeOf(context: Context): StoredScope {
  if (context.apiKey === undefined) return unlimitedScope()
  return context.apiKey.scope
}

/** Whether the request may take actions of `permission`. */
export function allows(context: Context, permission: KeyPermission): boolean {
  return scopeAllows(scopeOf(context), permission)
}

/** The id of the key the request came with, or null for a browser session. */
export function apiKeyIdOf(context: Context): string | null {
  if (context.apiKey === undefined) return null
  return context.apiKey.id
}

/** `viewerOrUserId` as a viewer; a bare user id reads with no key. */
export function asViewer(viewerOrUserId: Viewer | string): Viewer {
  if (typeof viewerOrUserId === "string") return fullViewer(viewerOrUserId)
  return viewerOrUserId
}

/** A user who reads with no key limiting them. */
export function fullViewer(userId: string): Viewer {
  return { userId, organizations: null, personal: true }
}

/** The signed-in caller as a `Viewer`; `UNAUTHORIZED` without one. */
export function viewerOf(context: Context): Viewer {
  const userId = requireUserId(context)
  const scope = scopeOf(context)
  return {
    userId,
    organizations: scope.organizations,
    personal: scope.personal,
  }
}

/** Whether `viewer` reaches what is shared through `organizationId`. */
export function reachesOrganization(
  viewer: Viewer,
  organizationId: string
): boolean {
  if (viewer.organizations === null) return true
  return viewer.organizations.includes(organizationId)
}

/** The caller as a `Viewer`, or null for an anonymous request. */
export function viewerOrNull(context: Context): Viewer | null {
  if (context.user === null) return null
  return viewerOf(context)
}

/**
 * Whether `viewer` reaches one of their own resources, shared through
 * `shares`: always with personal resources on, otherwise only when it is
 * shared with an organization the viewer reaches.
 */
export function ownedRowReaches(
  viewer: Viewer,
  shares: { organizationId: string }[]
): boolean {
  if (viewer.personal) return true
  return shares.some((share) =>
    reachesOrganization(viewer, share.organizationId)
  )
}

/**
 * The viewer's own `rows` as a list of their own resources shows them: all
 * of them with personal resources on, none otherwise (those shared with an
 * organization in scope come through it).
 */
export function ownRowsOf<Row>(viewer: Viewer, rows: Row[]): Row[] {
  if (!viewer.personal) return []
  return rows
}
