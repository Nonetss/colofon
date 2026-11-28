/**
 * The name a key shows. Each screen words an unnamed one differently, so the
 * caller brings the fallback.
 */
export function apiKeyName(
  key: { name: string | null },
  fallback: string
): string {
  if (key.name === null) return fallback
  const name = key.name.trim()
  if (name === "") return fallback
  return name
}
