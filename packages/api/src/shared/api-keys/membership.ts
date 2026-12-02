import { member } from "@nonete/db/schema"
import { type AnyColumn, and, eq, inArray, ne } from "drizzle-orm"
import type { Viewer } from "#shared/api-keys/request"

// The joins every "shared through an organization" query makes, narrowed to
// what an API key reaches.

/**
 * The join of the viewer's membership in the organization of a share
 * (`organizationId`), within the organizations the viewer reaches.
 */
export function viewerMembership(viewer: Viewer, organizationId: AnyColumn) {
  const joined = and(
    eq(member.organizationId, organizationId),
    eq(member.userId, viewer.userId)
  )
  if (viewer.organizations === null) return joined
  return and(joined, inArray(member.organizationId, viewer.organizations))
}

/**
 * Keeps the viewer's own resources (owned through `ownerId`) out of a query
 * of shared ones, as long as they are listed apart: with personal resources
 * on. Without them the viewer's own resources shared with an organization in
 * scope come through that organization, as another member's would.
 */
export function notOwnedBy(viewer: Viewer, ownerId: AnyColumn) {
  if (!viewer.personal) return undefined
  return ne(ownerId, viewer.userId)
}

/** Whether a query of shared resources can't find any for `viewer`. */
export function reachesNoOrganization(viewer: Viewer): boolean {
  return viewer.organizations !== null && viewer.organizations.length === 0
}

/**
 * Keeps a row whose organization is `organizationId` only when the viewer
 * reaches it; no condition for a viewer who reaches every organization.
 */
export function inViewerOrganizations(
  viewer: Viewer,
  organizationId: AnyColumn
) {
  if (viewer.organizations === null) return undefined
  return inArray(organizationId, viewer.organizations)
}
