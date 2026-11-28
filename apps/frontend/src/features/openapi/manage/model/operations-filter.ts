import type { OpenApiOperation } from "@/features/openapi/manage/model/types"
import { foldText } from "@/lib/fold-text"

// The operations sheet's filter, the same one `api_operations` applies:
// whatever holds the text in its id, path, summary or tags, ignoring case
// and accents.

export function filterOperations(
  operations: OpenApiOperation[],
  query: string
): OpenApiOperation[] {
  const needle = foldText(query.trim())
  if (needle === "") return operations
  return operations.filter((operation) =>
    [operation.id, operation.path, operation.summary ?? "", ...operation.tags]
      .map(foldText)
      .some((text) => text.includes(needle))
  )
}
