import { useMemo } from "react"
import { type SearchTexts, searchRows } from "@/lib/search/text-search"

/**
 * `searchRows`, keeping the result's identity between renders so a table's
 * rows don't change under it. `textsOf` must be stable (declared outside the
 * component).
 */
export function useSearchRows<TRow>(
  rows: TRow[],
  query: string,
  textsOf: (row: TRow) => SearchTexts
): TRow[] {
  return useMemo(() => searchRows(rows, query, textsOf), [rows, query, textsOf])
}
