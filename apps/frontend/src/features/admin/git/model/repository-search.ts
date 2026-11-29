import { matchesText } from "@/lib/search/text-search"

/**
 * Whether `repository` matches the search `query`: every word of it, ignoring
 * case and accents, appears in its name or slug. An empty query matches all.
 */
export function matchesSearch(
  repository: { name: string; slug: string },
  query: string
): boolean {
  return matchesText([repository.name, repository.slug], query)
}
