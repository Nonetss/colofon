import path from "node:path"
import { CLONE_DIR, HOSTED_DIR } from "@nonete/content"
import { child } from "@nonete/logger"
import { withSavedAccess } from "#shared/git-credentials/access"
import { createContentReader } from "#v1/content/clones/reader"
import { createGitHosting, gitSourceOf } from "#v1/content/git/hosting"
import { createContentHandler } from "#v1/content/handler"
import { repositoryStore } from "#v1/content/repositories/store"

// The content feature as the running app uses it: the reader over the
// clones of the stored repositories, the hosted root, the content handler,
// the git endpoint of the hosted repositories and the first sync. `docs`,
// `skills` and `content-editing` build their handlers on the reader in their
// own `runtime.ts`. Routers and the backend take these instances; tests
// build their own with the factories.

const contentLogger = child({ module: "content" })

/**
 * The clone root and the hosted root. The repo root is two levels above the
 * workspace the backend runs in, as for the root `.env`.
 */
const cloneRoot = path.resolve(process.cwd(), "../..", CLONE_DIR)
export const hostedRoot = path.resolve(process.cwd(), "../..", HOSTED_DIR)

export const contentReader = createContentReader({
  cloneRoot,
  repositories: repositoryStore,
  resolveSource: (repository) => gitSourceOf(repository, hostedRoot),
  withAccess: withSavedAccess,
  logger: contentLogger,
})

export const contentHandler = createContentHandler(contentReader, {
  hostedRoot,
})

/**
 * Fetch handler of the git endpoint (`/git/<slug>.git`) that serves the
 * hosted repositories; the backend mounts it outside oRPC.
 */
export const gitHttp = createGitHosting({
  hostedRoot,
  repositories: repositoryStore,
  reader: contentReader,
  logger: contentLogger,
})

/**
 * Starts the first sync of every content repository without waiting for it:
 * a slow or unreachable remote must not delay startup. The reader already
 * logs each failed sync, so the rejection is dropped here.
 */
export function startContentSync() {
  contentLogger.info({ cloneRoot }, "Syncing content repositories")
  contentHandler.sync().catch(() => undefined)
}
