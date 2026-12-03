import { z } from "zod"

// What an API key may reach: which of its user's organizations, whether the
// user's own resources, and which kinds of action. Stored in the key's
// `metadata` as `{ scope: StoredScope }`; a key without it is unlimited, as
// every key made before scopes existed.

/** The kinds of action a limited key may be granted, `<area>:<action>`. */
export const KEY_PERMISSIONS = [
  "repositories:manage",
  "content:edit",
  "notices:read",
  "notices:send",
  "secrets:use",
  "ssh:run",
  "ssh:manage",
  "apis:call",
  "apis:manage",
  "mcp:call",
  "mcp:configure",
  "admin",
] as const

export type KeyPermission = (typeof KEY_PERMISSIONS)[number]

/** Permissions only a key of an admin may hold. */
export const ADMIN_KEY_PERMISSIONS: readonly KeyPermission[] = [
  "mcp:configure",
  "admin",
]

export const keyPermissionSchema = z.enum(KEY_PERMISSIONS)

/**
 * A key's scope as it is stored and as the API takes and returns it. `null`
 * organizations are all of the user's, now or later; `null` permissions are
 * all of them.
 */
export const storedScopeSchema = z.object({
  organizations: z
    .array(z.string().min(1))
    .nullable()
    .describe(
      "The ids of the organizations the key reaches; null for every organization of the user"
    ),
  personal: z
    .boolean()
    .describe("Whether the key reaches the user's own resources"),
  permissions: z
    .array(keyPermissionSchema)
    .nullable()
    .describe(
      "The kinds of action the key may take; null for all of them. Reading the documentation is always allowed"
    ),
})

export type StoredScope = z.infer<typeof storedScopeSchema>

/** The scope of a key that reaches everything its user does. */
export function unlimitedScope(): StoredScope {
  return { organizations: null, personal: true, permissions: null }
}

/** What a key that can't be read reaches: the documentation of the site. */
function closedScope(): StoredScope {
  return { organizations: [], personal: false, permissions: [] }
}

/**
 * `scope` with the one rule between its parts applied: a key limited to some
 * organizations acts as a member of them, so it has no personal resources.
 */
export function normalizedScope(scope: StoredScope): StoredScope {
  if (scope.organizations === null || !scope.personal) return scope
  return { ...scope, personal: false }
}

/** Whether `scope` narrows anything its user reaches. */
export function isLimited(scope: StoredScope): boolean {
  return (
    scope.organizations !== null ||
    !scope.personal ||
    scope.permissions !== null
  )
}

/** Whether `scope` holds `permission`. */
export function scopeAllows(
  scope: StoredScope,
  permission: KeyPermission
): boolean {
  if (scope.permissions === null) return true
  return scope.permissions.includes(permission)
}

const storedMetadataSchema = z.looseObject({ scope: z.unknown().optional() })

type ParsedJson = { ok: true; value: unknown } | { ok: false }

/**
 * Better Auth stores `metadata` as JSON text (`"null"` for a key without
 * any) and, depending on the path that wrote it, may have stringified it
 * twice; a value already parsed is kept.
 */
function parseJson(value: unknown): ParsedJson {
  if (typeof value !== "string") return { ok: true, value }
  try {
    const parsed: unknown = JSON.parse(value)
    if (typeof parsed !== "string") return { ok: true, value: parsed }
    return { ok: true, value: JSON.parse(parsed) }
  } catch {
    return { ok: false }
  }
}

/**
 * The scope stored in a key's `metadata`: unlimited when it has none, and
 * closed (the site's documentation only) when what is there can't be read,
 * so a damaged scope never widens a key.
 */
export function scopeFromMetadata(metadata: unknown): StoredScope {
  const json = parseJson(metadata)
  if (!json.ok) return closedScope()
  if (json.value === null || json.value === undefined) return unlimitedScope()
  const parsed = storedMetadataSchema.safeParse(json.value)
  if (!parsed.success) return closedScope()
  if (parsed.data.scope === undefined) return unlimitedScope()
  const scope = storedScopeSchema.safeParse(parsed.data.scope)
  if (!scope.success) return closedScope()
  return normalizedScope(scope.data)
}
