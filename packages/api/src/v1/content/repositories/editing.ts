import { db } from "@nonete/db"
import {
  type ContentRepository,
  contentRepository,
  contentRepositoryShare,
  member,
} from "@nonete/db/schema"
import { env } from "@nonete/env/server"
import { and, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { Context } from "#context"
import { errors } from "#errors"
import { usesApiKey } from "#shared/procedures/session"

// Who may edit a repository's content through the platform. The procedures
// that edit and the ones that say who can both ask here.

/** The path the platform serves its hosted repositories' git from. */
const PLATFORM_GIT_PATH = "/git/"

export type EditingProblem =
  | "locked"
  | "platform-git"
  | "admins-only"
  | "read-only"

/** What each problem tells the caller. */
export const EDITING_MESSAGES: Record<EditingProblem, string> = {
  locked: "La edición por MCP está desactivada para este repositorio",
  "platform-git":
    "Un repositorio que apunta al git de esta plataforma no se puede editar por MCP",
  "admins-only":
    "Solo los administradores editan los repositorios de la plataforma",
  "read-only":
    "Solo puedes leer este repositorio: no tienes permiso para editarlo",
}

type Editor = { id: string; role?: string | null | undefined }

type Editable = Pick<ContentRepository, "id" | "url" | "ownerId" | "mcpEditing">

type Locked = Pick<ContentRepository, "url" | "ownerId">

export type EditingFacts = {
  /** Every locked repository. */
  locked: Locked[]
  /** The ids of the repositories shared with the user with edit permission. */
  sharedToEdit: ReadonlySet<string>
}

function parsedUrl(url: string): URL | undefined {
  try {
    return new URL(url)
  } catch {
    return undefined
  }
}

function decodedPath(pathname: string): string {
  try {
    return decodeURIComponent(pathname)
  } catch {
    return pathname
  }
}

/** The host and path of a remote, however its URL was written. */
function remoteParts(url: URL): { host: string; path: string } {
  const host = url.host.toLowerCase().replace(/\.(?=:|$)/, "")
  const path = decodedPath(url.pathname)
    .toLowerCase()
    .replace(/\/{2,}/g, "/")
  return { host, path }
}

/**
 * What two URLs of the same git remote have in common: host, port and path,
 * ignoring case, credentials, a trailing slash and `.git`. A hosted
 * repository's path is its own key.
 */
export function remoteKeyOf(url: string): string {
  const parsed = parsedUrl(url)
  if (parsed === undefined) return url.toLowerCase()
  const { host, path } = remoteParts(parsed)
  const bare = path
    .replace(/\/+$/, "")
    .replace(/\.git$/, "")
    .replace(/\/+$/, "")
  return `${host}${bare}`
}

/**
 * Whether `url` reaches the platform's own git endpoint, which takes any push:
 * writing through it would skip the hosted repository's permissions.
 */
function isPlatformGit(url: string): boolean {
  const parsed = parsedUrl(url)
  if (parsed === undefined) return false
  const { host, path } = remoteParts(parsed)
  const platform = remoteParts(new URL(env.CORS_ORIGIN))
  return host === platform.host && path.startsWith(PLATFORM_GIT_PATH)
}

/**
 * A lock covers its owner's other repositories on the same remote, and a
 * platform repository's lock covers anyone's, so a locked repository can't be
 * edited by adding it again.
 */
function isLocked(repository: Editable, locked: Locked[]): boolean {
  if (!repository.mcpEditing) return true
  const key = remoteKeyOf(repository.url)
  return locked.some(
    (other) =>
      (other.ownerId === null || other.ownerId === repository.ownerId) &&
      remoteKeyOf(other.url) === key
  )
}

/** Why `user` may not edit `repository`, which they can read; none if they may. */
export function editingProblemOf(
  user: Editor,
  repository: Editable,
  facts: EditingFacts
): EditingProblem | undefined {
  if (isLocked(repository, facts.locked)) return "locked"
  if (isPlatformGit(repository.url)) return "platform-git"
  if (repository.ownerId === null) {
    if (user.role === "admin") return undefined
    return "admins-only"
  }
  if (repository.ownerId === user.id) return undefined
  if (facts.sharedToEdit.has(repository.id)) return undefined
  return "read-only"
}

const repositoryOwner = alias(member, "editing_owner")

/**
 * The repositories `userId` may edit through a share: one with edit
 * permission on an organization where both they and the owner are members.
 */
async function sharedToEditBy(userId: string): Promise<ReadonlySet<string>> {
  const rows = await db
    .select({ repositoryId: contentRepositoryShare.repositoryId })
    .from(contentRepositoryShare)
    .innerJoin(
      member,
      and(
        eq(member.organizationId, contentRepositoryShare.organizationId),
        eq(member.userId, userId)
      )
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
    .where(eq(contentRepositoryShare.canEdit, true))
  return new Set(rows.map((row) => row.repositoryId))
}

/** What deciding for `userId` needs, read once for any number of repositories. */
export async function editingFactsOf(userId: string): Promise<EditingFacts> {
  const locked = await db.query.contentRepository.findMany({
    where: { mcpEditing: false },
    columns: { url: true, ownerId: true },
  })
  return { locked, sharedToEdit: await sharedToEditBy(userId) }
}

/** `editingProblemOf` for one repository, reading what it needs. */
export async function editingProblem(
  user: Editor,
  repository: Editable
): Promise<EditingProblem | undefined> {
  return editingProblemOf(user, repository, await editingFactsOf(user.id))
}

export const LOCKED_SOURCE_MESSAGE =
  "El repositorio tiene la edición por MCP desactivada: cambia su origen o bórralo desde la web"

/**
 * Refuses, for an API key, what would take a locked repository out of reach
 * of its lock: deleting it or giving it another source.
 */
export function assertUnlockedForKey(context: Context, row: ContentRepository) {
  if (row.mcpEditing || !usesApiKey(context)) return
  throw errors.FORBIDDEN({ message: LOCKED_SOURCE_MESSAGE })
}
