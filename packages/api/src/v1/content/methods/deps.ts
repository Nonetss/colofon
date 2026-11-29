import type { ContentReader } from "#v1/content/clones/reader"
import type { RepositorySources } from "#v1/content/repositories/sources"

// What every group of the content handler's methods is built on.

export type ContentMethodsDeps = {
  reader: ContentReader
  /** Folder holding the bare repository of each hosted repository. */
  hostedRoot: string
  sources: RepositorySources
}
