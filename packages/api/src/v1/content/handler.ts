import type { RemoteCheck } from "@nonete/content"
import type { ContentReader } from "#v1/content/clones/reader"
import { checkUserRemoteWithTrusted } from "#v1/content/git/trusted-hosts"
import { createOwnMethods } from "#v1/content/methods/own"
import { createPlatformMethods } from "#v1/content/methods/platform"
import { createSchemaMethods } from "#v1/content/methods/schemas"
import { createSharedMethods } from "#v1/content/methods/shared"
import { createRepositorySources } from "#v1/content/repositories/sources"

// The content handler: its methods live in `methods/`, one file per group
// (the editor schemas, the platform's repositories, a user's own and the
// ones shared with them), built here over one reader and one hosted root.

export type ContentHandlerOptions = {
  /** Folder holding the bare repository of each hosted repository. */
  hostedRoot: string
  /** Vets a user's remote before its branches are read; tests replace it. */
  checkRemote?: (url: string) => Promise<RemoteCheck>
}

/** The content handler over `reader`; tests build one with fakes. */
export function createContentHandler(
  reader: ContentReader,
  options: ContentHandlerOptions
) {
  const { hostedRoot, checkRemote = checkUserRemoteWithTrusted } = options
  const deps = {
    reader,
    hostedRoot,
    sources: createRepositorySources({ hostedRoot, checkRemote }),
  }
  return {
    ...createSchemaMethods(deps),
    ...createPlatformMethods(deps),
    ...createOwnMethods(deps),
    ...createSharedMethods(deps),
  }
}
