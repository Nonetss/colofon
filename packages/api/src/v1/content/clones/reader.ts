import { rm, stat } from "node:fs/promises"
import path from "node:path"
import {
  type ContentDeclarations,
  cloneFolder,
  createRepoSync,
  describeRepository,
  loadContent,
  pruneClones,
  type RemoteCheck,
  readCatalog,
  readEditDates,
  readSite,
  redactCredentials,
  resolveContentRoot,
  type Site,
  type SiteRoutes,
  type SyncResult,
} from "@nonete/content"
import type { Logger } from "pino"
import type { Viewer } from "#shared/api-keys/request"
import { isHosted } from "#v1/content/git/hosting"
import { checkUserRemoteWithTrusted } from "#v1/content/git/trusted-hosts"

// Reads the content repositories' declarations for the content feature. Each
// repository is a row (looked up through `repositories`, so tests need no
// database) and a clone in its own folder under `cloneRoot`, which `sync`
// refreshes. A clone is read in place on every request; the pages built from
// it are kept until a sync changes its checkout.

/** What the reader needs from a stored content repository. */
export type StoredRepository = {
  id: string
  slug: string
  /** Display name, as the admin screen shows it. */
  name: string
  url: string
  ref: string
  /** The folder of the git repository the content is in; "" is the root. */
  contentPath: string
  /** The user it is private to; `null` for a platform repository. */
  ownerId: string | null
  /** The saved git credential its clone uses, if any. */
  credentialId: string | null
}

/**
 * The repositories shared with a user through their organizations, by id,
 * each with the name of the first of those organizations by name.
 */
export type SharedRepositories = ReadonlyMap<string, string>

/**
 * What a signed-in user reads: the platform's, those shared with them and,
 * when `personal`, their own (an API key may leave them out).
 */
export type UserAudience = {
  userId: string
  shared: SharedRepositories
  personal: boolean
}

/**
 * Whose repositories a read may see: `platform` the ones without an owner,
 * a `UserAudience` those, that user's own and the ones shared with them,
 * `all` every one (syncs, git hosting).
 */
export type RepositoryAudience = "all" | "platform" | UserAudience

/** What a signed-in viewer reads; the platform's alone without a session. */
export async function audienceOfUser(
  viewer: Viewer | null,
  repositories: Pick<RepositoryStore, "sharedWith">
): Promise<RepositoryAudience> {
  if (viewer === null) return "platform"
  return {
    userId: viewer.userId,
    shared: await repositories.sharedWith(viewer),
    personal: viewer.personal,
  }
}

/**
 * Whether `repository` is a user's external one, whose remote is vetted and
 * reached over https only. A hosted one reads the platform's own bare
 * repository.
 */
function hasRemoteToVet(
  repository: Pick<StoredRepository, "ownerId" | "slug" | "url">
): boolean {
  return repository.ownerId !== null && !isHosted(repository)
}

/** Whether `repository` is within `audience`. */
export function isVisibleTo(
  repository: Pick<StoredRepository, "id" | "ownerId">,
  audience: RepositoryAudience
): boolean {
  if (audience === "all") return true
  if (repository.ownerId === null) return true
  if (audience === "platform") return false
  if (audience.personal && repository.ownerId === audience.userId) return true
  return audience.shared.has(repository.id)
}

/** Where the reader finds the repositories and records their syncs. */
export type RepositoryStore = {
  find: (
    slug: string,
    audience: RepositoryAudience
  ) => Promise<StoredRepository | undefined>
  list: (audience: RepositoryAudience) => Promise<StoredRepository[]>
  /**
   * The repositories shared with the viewer: through an organization the
   * viewer reaches where both they and the repository's owner are members.
   */
  sharedWith: (viewer: Viewer) => Promise<SharedRepositories>
  recordSync: (id: string, result: SyncResult) => Promise<void>
}

export type ContentReaderOptions = {
  cloneRoot: string
  repositories: RepositoryStore
  /** What git clones a repository from: its URL, or a hosted one's folder. */
  resolveSource: (repository: StoredRepository) => string
  logger: Pick<Logger, "info" | "warn">
  /**
   * Vets the URL of a user's repository before each of its syncs; tests
   * replace it so they need no network.
   */
  checkRemote?: (url: string) => Promise<RemoteCheck>
  /**
   * The repository with a saved credential put in its URL, run just before a
   * sync; it throws when the credential can't be used. None by default.
   */
  withAccess?: (repository: StoredRepository) => Promise<StoredRepository>
}

/** A repository and its declarations, `undefined` without valid content. */
export type RepositoryContent = {
  repository: StoredRepository
  declarations: ContentDeclarations | undefined
}

/** A repository's declarations and its pages, `undefined` without content. */
export type RepositorySite = {
  repository: StoredRepository
  declarations: ContentDeclarations | undefined
  site: Site | undefined
}

/** Where the reader's pages, links and images live for the repository `slug`. */
export function readerRoutesOf(slug: string): SiteRoutes {
  return {
    routeOf: (pagePath) => {
      if (pagePath === "") return `/${slug}`
      return `/${slug}/${pagePath}`
    },
    fileUrlOf: (docsPath) =>
      `/api/v1/docs/${slug}/files/${encodeURI(docsPath)}`,
  }
}

export type RepositorySyncOutcome = {
  repository: StoredRepository
  result: SyncResult
}

export type ContentReader = {
  /**
   * The repository with `slug` and its current declarations, the last valid
   * ones when its content is now invalid; `undefined` for an unknown slug.
   */
  content: (
    slug: string,
    audience: RepositoryAudience
  ) => Promise<RepositoryContent | undefined>
  /**
   * The repository with `slug`, its declarations and its pages, read once
   * per checkout and slug: a sync that changes the checkout (the first one
   * counts) or a removal drops them. `undefined` for an unknown slug.
   */
  site: (
    slug: string,
    audience: RepositoryAudience
  ) => Promise<RepositorySite | undefined>
  /**
   * The folder the repository's content is read from (its clone folder
   * joined with its content path), `undefined` when that is missing or
   * resolves outside the clone.
   */
  contentRoot: (repository: StoredRepository) => Promise<string | undefined>
  /** Brings the repository's clone to its ref and records the outcome. */
  sync: (repository: StoredRepository) => Promise<SyncResult>
  /**
   * Syncs every stored repository, one after another, so one failure never
   * stops the rest; then removes the clones of repositories that no longer
   * exist.
   */
  syncAll: () => Promise<RepositorySyncOutcome[]>
  /**
   * Starts `sync` without waiting for it; a failure is logged, never thrown.
   */
  syncInBackground: (repository: StoredRepository) => void
  /** Removes a deleted repository's clone. */
  remove: (repository: StoredRepository) => Promise<void>
}

type RepoSync = { key: string; run: () => Promise<SyncResult> }

/** The pages of a content folder, with the routes of `slug` in them. */
type CachedSite = { slug: string; built: Promise<Site> }

function keepAsIs(repository: StoredRepository): Promise<StoredRepository> {
  return Promise.resolve(repository)
}

export function createContentReader(
  options: ContentReaderOptions
): ContentReader {
  const { cloneRoot, repositories, resolveSource, logger } = options
  const { checkRemote = checkUserRemoteWithTrusted, withAccess = keepAsIs } =
    options
  const lastValid = new Map<string, ContentDeclarations>()
  const reportedProblems = new Map<string, string>()
  // One sync per clone folder, replaced when the URL or ref changes.
  const repoSyncs = new Map<string, RepoSync>()
  // The pages of each content folder, built on first read.
  const sites = new Map<string, CachedSite>()
  // The source and commit the last sync left in each clone folder.
  const checkouts = new Map<string, string>()
  // A count of the drops of `sites`, and the last one of each clone folder.
  let drops = 0
  const droppedAt = new Map<string, number>()

  async function content(slug: string, audience: RepositoryAudience) {
    const repository = await repositories.find(slug, audience)
    if (repository === undefined) return undefined
    return { repository, declarations: await declarationsOf(repository) }
  }

  async function declarationsOf(repository: StoredRepository) {
    const clone = cloneFolder(cloneRoot, repository.id)
    const key = keyOf(repository)
    // Not cloned yet: nothing to read and nothing to report.
    if (!(await isFolder(clone))) return lastValid.get(key)
    const resolved = await resolveContentRoot(clone, repository.contentPath)
    if (!resolved.ok) {
      reportOnce(key, resolved.reason, () =>
        logger.warn(
          { source: describeRepository(repository), reason: resolved.reason },
          "Content folder is unusable; serving no content"
        )
      )
      return undefined
    }
    const result = await loadContent(resolved.root)
    if (result.ok) {
      lastValid.set(key, result.content)
      reportedProblems.delete(key)
      return result.content
    }
    // Logged once per distinct list: the editor asks on every keystroke.
    reportOnce(key, JSON.stringify(result.problems), () =>
      logger.warn(
        {
          source: describeRepository(repository),
          problems: result.problems,
        },
        "Content is invalid; serving the last valid declarations"
      )
    )
    return lastValid.get(key)
  }

  /** Runs `log` unless `signature` is what was last reported for `key`. */
  function reportOnce(key: string, signature: string, log: () => void) {
    if (reportedProblems.get(key) === signature) return
    reportedProblems.set(key, signature)
    log()
  }

  /** The cache key of a repository's content: its content root, resolved or not. */
  function keyOf(repository: StoredRepository) {
    return path.join(
      cloneFolder(cloneRoot, repository.id),
      repository.contentPath
    )
  }

  async function site(slug: string, audience: RepositoryAudience) {
    // Taken first: a drop from here on makes what this call reads too old.
    const readFrom = drops
    const repository = await repositories.find(slug, audience)
    if (repository === undefined) return undefined
    const declarations = await declarationsOf(repository)
    if (declarations === undefined)
      return { repository, declarations, site: undefined }
    return {
      repository,
      declarations,
      site: await siteOf(repository, declarations, readFrom),
    }
  }

  function siteOf(
    repository: StoredRepository,
    declarations: ContentDeclarations,
    readFrom: number
  ): Promise<Site> {
    const key = keyOf(repository)
    // A read that a drop overtook is answered, but never kept.
    if (droppedSince(cloneFolder(cloneRoot, repository.id), readFrom)) {
      return buildSite(repository, declarations, key)
    }
    const cached = sites.get(key)
    if (cached?.slug === repository.slug) return cached.built
    const built = buildSite(repository, declarations, key)
    sites.set(key, { slug: repository.slug, built })
    // A failed build is not kept, so the next read tries again.
    built.catch(() => sites.delete(key))
    return built
  }

  async function buildSite(
    repository: StoredRepository,
    declarations: ContentDeclarations,
    folder: string
  ): Promise<Site> {
    const [catalog, editDates] = await Promise.all([
      readCatalog(folder, declarations),
      editDatesOf(repository),
    ])
    const catalogProblems = [...catalog.values()].flatMap(
      (type) => type.problems
    )
    if (catalogProblems.length > 0) {
      logger.warn(
        {
          source: describeRepository(repository),
          problems: catalogProblems,
        },
        "Catalog entities have problems"
      )
    }
    const built = await readSite(
      folder,
      declarations,
      catalog,
      readerRoutesOf(repository.slug),
      editDates
    )
    if (built.problems.length > 0) {
      logger.warn(
        {
          source: describeRepository(repository),
          problems: built.problems,
        },
        "Content pages have problems"
      )
    }
    return built
  }

  /** The clone's last commit date per file; none when git can't tell. */
  async function editDatesOf(
    repository: StoredRepository
  ): Promise<ReadonlyMap<string, string>> {
    try {
      return await readEditDates(
        cloneFolder(cloneRoot, repository.id),
        undefined,
        repository.contentPath
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      logger.warn(
        {
          source: describeRepository(repository),
          error: redactCredentials(message, repository.url),
        },
        "Edit dates could not be read; pages have none"
      )
      // So the next sync drops these pages even at the same commit.
      checkouts.delete(cloneFolder(cloneRoot, repository.id))
      return new Map()
    }
  }

  async function contentRoot(repository: StoredRepository) {
    const resolved = await resolveContentRoot(
      cloneFolder(cloneRoot, repository.id),
      repository.contentPath
    )
    if (!resolved.ok) return undefined
    return resolved.root
  }

  /** Drops the keys of `cache` that belong to the clone folder `clone`. */
  function forgetIn(cache: Map<string, unknown>, clone: string) {
    for (const key of cache.keys()) {
      if (key === clone || key.startsWith(`${clone}${path.sep}`)) {
        cache.delete(key)
      }
    }
  }

  function forgetSites(clone: string) {
    drops += 1
    droppedAt.set(clone, drops)
    forgetIn(sites, clone)
  }

  /** Whether the sites of `clone` were dropped after the drop `count`. */
  function droppedSince(clone: string, count: number) {
    const last = droppedAt.get(clone)
    return last !== undefined && last > count
  }

  function forgetCaches(clone: string) {
    forgetIn(lastValid, clone)
    forgetIn(reportedProblems, clone)
    checkouts.delete(clone)
    forgetSites(clone)
  }

  /**
   * Drops the pages of `clone` unless the sync left it as the previous one
   * did. After a failed sync, or before the first one, what the folder holds
   * is unknown, so the next successful sync drops them.
   */
  function trackCheckout(clone: string, source: string, result: SyncResult) {
    if (!result.ok) {
      checkouts.delete(clone)
      return
    }
    const checkout = JSON.stringify([source, result.commit])
    if (checkouts.get(clone) === checkout) return
    checkouts.set(clone, checkout)
    forgetSites(clone)
  }

  /** Runs the sync, after vetting the remote of a user's repository. */
  async function runSync(repository: StoredRepository): Promise<SyncResult> {
    const accessible = await accessibleOrError(repository)
    if (!accessible.ok) return accessible
    if (hasRemoteToVet(repository)) {
      const checked = await checkRemote(accessible.repository.url)
      if (!checked.ok) return { ok: false, error: checked.error }
    }
    const repoSync = repoSyncFor(accessible.repository)
    const result = await repoSync.run()
    trackCheckout(cloneFolder(cloneRoot, repository.id), repoSync.key, result)
    return result
  }

  /** `repository` ready to clone, or why its credential can't be used. */
  async function accessibleOrError(
    repository: StoredRepository
  ): Promise<
    { ok: true; repository: StoredRepository } | { ok: false; error: string }
  > {
    try {
      return { ok: true, repository: await withAccess(repository) }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return { ok: false, error: message }
    }
  }

  async function sync(repository: StoredRepository) {
    const result = await runSync(repository)
    if (result.ok) {
      logger.info(
        { source: describeRepository(repository), commit: result.commit },
        "Content repository synced"
      )
    } else {
      logger.warn(
        { source: describeRepository(repository), error: result.error },
        "Content repository sync failed; keeping the last checkout"
      )
    }
    await repositories.recordSync(repository.id, result)
    return result
  }

  function repoSyncFor(repository: StoredRepository) {
    const root = cloneFolder(cloneRoot, repository.id)
    const key = JSON.stringify([repository.url, repository.ref])
    const existing = repoSyncs.get(root)
    if (existing !== undefined && existing.key === key) return existing
    const created = {
      key,
      run: createRepoSync({
        url: resolveSource(repository),
        ref: repository.ref,
        root,
        httpsOnly: hasRemoteToVet(repository),
      }),
    }
    repoSyncs.set(root, created)
    return created
  }

  async function syncAll() {
    const stored = await repositories.list("all")
    const outcomes: RepositorySyncOutcome[] = []
    for (const repository of stored) {
      outcomes.push({ repository, result: await syncIsolated(repository) })
    }
    const removed = await pruneClones(
      cloneRoot,
      stored.map((repository) => repository.id)
    )
    for (const entry of removed) forget(entry)
    if (removed.length > 0) {
      logger.info({ removed }, "Removed clones of deleted content repositories")
    }
    return outcomes
  }

  // `sync` reports git failures as results; this also catches a failure to
  // record one, so the next repository still gets its turn.
  async function syncIsolated(
    repository: StoredRepository
  ): Promise<SyncResult> {
    try {
      return await sync(repository)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const redacted = redactCredentials(message, repository.url)
      logger.warn(
        { source: describeRepository(repository), error: redacted },
        "Content repository sync failed"
      )
      return { ok: false, error: redacted }
    }
  }

  function forget(id: string) {
    const folder = cloneFolder(cloneRoot, id)
    forgetCaches(folder)
    repoSyncs.delete(folder)
  }

  async function remove(repository: StoredRepository) {
    await rm(cloneFolder(cloneRoot, repository.id), {
      recursive: true,
      force: true,
    })
    forget(repository.id)
  }

  function syncInBackground(repository: StoredRepository) {
    void syncIsolated(repository)
  }

  return {
    content,
    site,
    contentRoot,
    sync,
    syncAll,
    syncInBackground,
    remove,
  }
}

async function isFolder(folder: string): Promise<boolean> {
  try {
    return (await stat(folder)).isDirectory()
  } catch {
    return false
  }
}
