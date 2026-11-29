import type { OpenApiOperation } from "@/features/openapi/manage/model/types"
import { foldText } from "@/lib/search/fold-text"

// The operations sheet's filter, the same one `api_operations` applies:
// whatever holds the text in its id, path, summary or tags, ignoring case
// and accents; and its grouping by tag, as Swagger UI and Scalar show them.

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

/** One tag's operations; `tag` is `null` for the operations without one. */
export type OperationGroup = {
  tag: string | null
  operations: OpenApiOperation[]
}

/**
 * The operations by tag, tags in first-seen order: an operation with
 * several tags is under each, and those without one go last.
 */
export function groupOperationsByTag(
  operations: OpenApiOperation[]
): OperationGroup[] {
  const byTag = new Map<string, OpenApiOperation[]>()
  const untagged: OpenApiOperation[] = []
  for (const operation of operations) {
    if (operation.tags.length === 0) untagged.push(operation)
    for (const tag of operation.tags) {
      const group = byTag.get(tag)
      if (group === undefined) byTag.set(tag, [operation])
      else group.push(operation)
    }
  }
  const groups: OperationGroup[] = [...byTag].map(([tag, list]) => ({
    tag,
    operations: list,
  }))
  if (untagged.length > 0) groups.push({ tag: null, operations: untagged })
  return groups
}
