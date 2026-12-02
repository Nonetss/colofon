import type { SyncResult } from "@nonete/content"
import { db } from "@nonete/db"
import {
  type ContentRepository,
  contentRepository,
  contentRepositoryShare,
  member,
  organization,
} from "@nonete/db/schema"
import { and, asc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import {
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import { asViewer, type Viewer } from "#shared/api-keys/request"
import { assertFound } from "#shared/procedures/not-found"
import type {
  RepositoryAudience,
  RepositoryStore,
  SharedRepositories,
} from "#v1/content/clones/reader"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"

// The stored content repositories: finding a row within an audience, the
// shares that let another user read one, and the writes a sync or a lock
// makes on it.

export const REPOSITORY_NOT_FOUND = "Repositorio de contenido no encontrado"

/** The fields a sync's outcome writes on its repository's row. */
export function syncFields(result: SyncResult, at: Date) {
  if (result.ok) {
    return { lastSyncedAt: at, lastCommit: result.commit, lastSyncError: null }
  }
  // A failed sync keeps the last checkout, so the last commit stays.
  return { lastSyncedAt: at, lastSyncError: result.error }
}

/**
 * Whether recording `result` changes what `before` shows of the last sync:
 * its status (the error, or none) or its commit. A failure keeps the commit.
 */
export function changesSyncState(
  before: Pick<ContentRepository, "lastCommit" | "lastSyncError">,
  result: SyncResult
): boolean {
  if (!result.ok) return before.lastSyncError !== result.error
  return before.lastSyncError !== null || before.lastCommit !== result.commit
}

/** A user's repository, as what a live change reaches. */
export function repositoryTarget(id: string, ownerId: string): LiveTarget {
  return { kind: "repository", id, ownerId }
}

/** The relational `where` that keeps the rows within `audience`. */
export function audienceFilter(audience: RepositoryAudience) {
  if (audience === "all") return {}
  if (audience === "platform") return { ownerId: { isNull: true as const } }
  const visible: (
    | { ownerId: { isNull: true } }
    | { ownerId: string }
    | { id: { in: string[] } }
  )[] = [{ ownerId: { isNull: true as const } }]
  if (audience.personal) visible.push({ ownerId: audience.userId })
  const shared = [...audience.shared.keys()]
  if (shared.length > 0) visible.push({ id: { in: shared } })
  return { OR: visible }
}

export const repositoryOwner = alias(member, "repository_owner")

/**
 * The repositories shared with the viewer: a share names an organization
 * the viewer reaches where both they and the repository's owner are members,
 * so a share outlived by the owner's membership reads as none. Each keeps
 * the first organization's name, by name. A user id reads as a viewer with
 * no key limiting them.
 */
export async function sharedRepositoriesOf(
  viewerOrUserId: Viewer | string
): Promise<SharedRepositories> {
  const viewer = asViewer(viewerOrUserId)
  if (reachesNoOrganization(viewer)) return new Map()
  const rows = await db
    .select({
      repositoryId: contentRepositoryShare.repositoryId,
      organizationName: organization.name,
    })
    .from(contentRepositoryShare)
    .innerJoin(
      member,
      viewerMembership(viewer, contentRepositoryShare.organizationId)
    )
    .innerJoin(
      contentRepository,
      eq(contentRepository.id, contentRepositoryShare.repositoryId)
    )
    .innerJoin(
      repositoryOwner,
      and(
        eq(
          repositoryOwner.organizationId,
          contentRepositoryShare.organizationId
        ),
        eq(repositoryOwner.userId, contentRepository.ownerId)
      )
    )
    .innerJoin(
      organization,
      eq(organization.id, contentRepositoryShare.organizationId)
    )
    .orderBy(asc(organization.name))
  const shared = new Map<string, string>()
  for (const row of rows) {
    if (!shared.has(row.repositoryId))
      shared.set(row.repositoryId, row.organizationName)
  }
  return shared
}

export function findRow(slug: string, audience: RepositoryAudience) {
  return db.query.contentRepository.findFirst({
    where: { slug, ...audienceFilter(audience) },
  })
}

/**
 * The repository `slug` when another user owns it and shared it with the
 * viewer, with the name of the organization it comes from. The owner's own
 * repositories, the platform's and the ones not shared with them are none.
 */
export async function findShared(slug: string, viewer: Viewer) {
  const { userId } = viewer
  const shared = await sharedRepositoriesOf(viewer)
  if (shared.size === 0) return undefined
  const row = await db.query.contentRepository.findFirst({
    where: { slug, id: { in: [...shared.keys()] } },
  })
  if (row === undefined || row.ownerId === userId) return undefined
  const organization = shared.get(row.id)
  if (organization === undefined) return undefined
  return { row, organization }
}

/** One of `userId`'s repositories, with the organizations it is shared with. */
export function findOwned(slug: string, userId: string) {
  return db.query.contentRepository.findFirst({
    where: { slug, ownerId: userId },
    with: { shares: { with: { organization: true } } },
  })
}

/** Writes `row`'s lock and answers the stored row. */
export async function writeEditing(
  row: ContentRepository,
  enabled: boolean
): Promise<ContentRepository> {
  const [updated] = await db
    .update(contentRepository)
    .set({ mcpEditing: enabled })
    .where(eq(contentRepository.id, row.id))
    .returning()
  return assertFound(updated, REPOSITORY_NOT_FOUND)
}

/** The stored repositories, read and updated through Drizzle. */
export const repositoryStore: RepositoryStore = {
  find: findRow,
  list: (audience) =>
    db.query.contentRepository.findMany({
      where: audienceFilter(audience),
      orderBy: { name: "asc" },
    }),
  sharedWith: sharedRepositoriesOf,
  recordSync: async (id, result) => {
    const before = await db.query.contentRepository.findFirst({
      where: { id },
      columns: { ownerId: true, lastCommit: true, lastSyncError: true },
    })
    await db
      .update(contentRepository)
      .set(syncFields(result, new Date()))
      .where(eq(contentRepository.id, id))
    // The platform's repositories have no live audience.
    if (before === undefined || before.ownerId === null) return
    if (!changesSyncState(before, result)) return
    liveNotifier().publish({
      targets: [repositoryTarget(id, before.ownerId)],
      topics: ["repositories"],
    })
  },
}
