import { foldText } from "@/lib/search/fold-text"

/** What a row can be found by; `null` for a field it doesn't have. */
export type SearchTexts = readonly (string | null)[]

/**
 * Whether the texts match the search `query`: every word of it, ignoring case
 * and accents, appears in one of them. A blank query matches all.
 */
export function matchesText(texts: SearchTexts, query: string): boolean {
  // Joined by a line break, which no word holds, so none spans two texts.
  const haystack = foldText(texts.filter((text) => text !== null).join("\n"))
  return foldText(query)
    .split(/\s+/)
    .filter((word) => word !== "")
    .every((word) => haystack.includes(word))
}

/** The rows matching the query: the same list while it is blank. */
export function searchRows<TRow>(
  rows: TRow[],
  query: string,
  textsOf: (row: TRow) => SearchTexts
): TRow[] {
  if (query.trim() === "") return rows
  return rows.filter((row) => matchesText(textsOf(row), query))
}
