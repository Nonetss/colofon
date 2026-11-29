import { publicUrl } from "@nonete/content"
import type { ContentRepository } from "@nonete/db/schema"
import { env } from "@nonete/env/server"
import {
  organizationsOf,
  type SharedOrganization,
} from "#shared/organizations/shares"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { hostedMarkerOf, isHosted } from "#v1/content/git/hosting"
import type {
  ContentRepositoryOutput,
  OwnRepositoryOutput,
  SharedRepositoryOutput,
} from "#v1/content/output"
import {
  type EditingFacts,
  editingProblemOf,
} from "#v1/content/repositories/editing"

// A stored repository as each procedure answers it: the platform's, the
// owner's with its shares, and another user's shared one.

/** Public path of the schema endpoints; each repository's hang from it. */
export const SCHEMAS_PATH = "/api/v1/content/schemas"

/** The absolute URL of a repository's schema catalog. */
export function catalogUrlOf(slug: string): string {
  return `${env.CORS_ORIGIN}${SCHEMAS_PATH}/${slug}`
}

/**
 * The absolute git URL to clone and push `row` with, when it is hosted;
 * `null` for an external repository.
 */
export function pushUrlOf(row: ContentRepository): string | null {
  if (!isHosted(row)) return null
  return `${env.CORS_ORIGIN}${hostedMarkerOf(row.slug)}`
}

export function toRepository(row: ContentRepository): ContentRepositoryOutput {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    url: publicUrl(row.url),
    credentialId: row.credentialId,
    hosted: isHosted(row),
    pushUrl: pushUrlOf(row),
    ref: row.ref,
    path: row.contentPath,
    mcpEditing: row.mcpEditing,
    catalogUrl: catalogUrlOf(row.slug),
    lastSyncedAt: toIsoOrNull(row.lastSyncedAt),
    lastCommit: row.lastCommit,
    lastSyncError: row.lastSyncError,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

/** An organization a repository is shared with, and what its members may do. */
export type OwnShare = SharedOrganization & { canEdit: boolean }

/** `organizations`, each saying whether it can edit. */
export function withPermissions(
  organizations: SharedOrganization[],
  readOnly: ReadonlySet<string>
): OwnShare[] {
  return organizations.map((organization) => ({
    ...organization,
    canEdit: !readOnly.has(organization.id),
  }))
}

/** The organizations of `shares`, by name, with their permission. */
export function ownSharesOf(
  shares: { canEdit: boolean; organization: SharedOrganization | null }[]
): OwnShare[] {
  const readOnly = new Set<string>()
  for (const share of shares) {
    if (share.canEdit || share.organization === null) continue
    readOnly.add(share.organization.id)
  }
  return withPermissions(organizationsOf(shares), readOnly)
}

export function toOwnRepository(
  row: ContentRepository,
  organizations: OwnShare[]
): OwnRepositoryOutput {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    url: publicUrl(row.url),
    credentialId: row.credentialId,
    hosted: isHosted(row),
    pushUrl: pushUrlOf(row),
    ref: row.ref,
    path: row.contentPath,
    mcpEditing: row.mcpEditing,
    lastSyncedAt: toIsoOrNull(row.lastSyncedAt),
    lastCommit: row.lastCommit,
    lastSyncError: row.lastSyncError,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    organizations,
  }
}

export function toSharedRepository(
  row: ContentRepository,
  organization: string,
  userId: string,
  facts: EditingFacts
): SharedRepositoryOutput {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    hosted: isHosted(row),
    ref: row.ref,
    path: row.contentPath,
    lastSyncedAt: toIsoOrNull(row.lastSyncedAt),
    lastCommit: row.lastCommit,
    lastSyncError: row.lastSyncError,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
    organization,
    // A shared repository is another user's, so no role changes the answer.
    editable: editingProblemOf({ id: userId }, row, facts) === undefined,
  }
}
