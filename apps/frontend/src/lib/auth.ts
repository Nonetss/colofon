/**
 * `true` when the given user has the Better Auth `admin` role.
 *
 * Better Auth's `User` type doesn't expose `role` — the admin plugin attaches
 * it at runtime — so callers ask this helper instead of reading it
 * themselves.
 *
 * Pass `null` or `undefined` for "not signed in". Pass any non-user object
 * (e.g. a server-side `Astro.locals.user` that may or may not have `role`)
 * and the helper safely returns `false` instead of throwing.
 */
export function isAdminUser(user: unknown): boolean {
  if (typeof user !== "object" || user === null) return false
  if (!("role" in user)) return false
  return user.role === "admin"
}
