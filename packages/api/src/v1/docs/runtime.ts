import { repositoryStore } from "#v1/content/repositories/store"
import { contentReader } from "#v1/content/runtime"
import { createDocsHandler } from "#v1/docs/handler"

// The docs handler the running app uses, over the content reader; tests
// build their own with the factory.

export const docsHandler = createDocsHandler({
  reader: contentReader,
  repositories: repositoryStore,
})
