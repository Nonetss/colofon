import { contentReader, hostedRoot } from "#v1/content/runtime"
import { createContentEditingHandler } from "#v1/content-editing/handler"

// The content editing handler the running app uses, over the content
// reader and the hosted root; tests build their own with the factory.

export const contentEditingHandler = createContentEditingHandler({
  reader: contentReader,
  hostedRoot,
})
