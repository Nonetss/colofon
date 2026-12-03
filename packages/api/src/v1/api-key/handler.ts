import { auth } from "@nonete/auth"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import {
  ADMIN_KEY_PERMISSIONS,
  normalizedScope,
  type StoredScope,
  scopeFromMetadata,
} from "#shared/api-keys/scope"
import { ownersOrganizations } from "#shared/organizations/shares"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { requireUserId } from "#shared/procedures/session"
import type { apiKeyInput } from "#v1/api-key/input"

type StoredApiKey = Awaited<
  ReturnType<typeof auth.api.listApiKeys>
>["apiKeys"][number]

/** A key as `list` and `update` return it: no secret, dates as ISO strings. */
function toListItem(apiKey: StoredApiKey) {
  return {
    id: apiKey.id,
    name: apiKey.name,
    start: apiKey.start,
    prefix: apiKey.prefix,
    enabled: apiKey.enabled,
    expiresAt: toIsoOrNull(apiKey.expiresAt),
    createdAt: toIso(apiKey.createdAt),
    updatedAt: toIso(apiKey.updatedAt),
    scope: scopeFromMetadata(apiKey.metadata),
  }
}

/**
 * `scope` without repeated entries, checked against the caller: only
 * organizations they belong to, and the admin-only permissions only for an
 * admin. `BAD_REQUEST` otherwise.
 */
async function checkedScope(
  context: Context,
  scope: StoredScope
): Promise<StoredScope> {
  const userId = requireUserId(context)
  const permissions = uniqueOrNull(scope.permissions)
  if (
    context.user?.role !== "admin" &&
    permissions?.some((permission) =>
      ADMIN_KEY_PERMISSIONS.includes(permission)
    )
  ) {
    throw errors.BAD_REQUEST({
      message: "Solo un administrador puede dar ese permiso a una API key",
    })
  }
  const organizations = uniqueOrNull(scope.organizations)
  if (organizations !== null) {
    const memberships = await ownersOrganizations(userId, organizations)
    if (memberships.length !== organizations.length) {
      throw errors.BAD_REQUEST({
        message: "No perteneces a una de las organizaciones elegidas",
      })
    }
  }
  return normalizedScope({
    organizations,
    personal: scope.personal,
    permissions,
  })
}

function uniqueOrNull<T>(values: T[] | null): T[] | null {
  if (values === null) return null
  return [...new Set(values)]
}

/** The key's `metadata` for `scope`; nothing else is stored there. */
function scopeMetadata(scope: StoredScope) {
  return { scope }
}

/** The `metadata` body field for `scope`, or none when it is omitted. */
async function scopeToStore(
  context: Context,
  scope: StoredScope | undefined
): Promise<{ metadata?: { scope: StoredScope } }> {
  if (scope === undefined) return {}
  return { metadata: scopeMetadata(await checkedScope(context, scope)) }
}

function nameToStore(name: string | undefined): { name?: string } {
  if (name === undefined) return {}
  return { name }
}

export const apiKeyHandler = {
  create: async ({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof apiKeyInput.create>
  }) => {
    const scope = await scopeToStore(context, input.scope)
    const apiKey = await auth.api.createApiKey({
      headers: context.headers,
      body: {
        configId: "default",
        name: input.name,
        expiresIn: input.expiresIn,
        ...scope,
      },
    })

    return {
      ...apiKey,
      scope: scopeFromMetadata(apiKey.metadata),
      lastRefillAt: toIsoOrNull(apiKey.lastRefillAt),
      lastRequest: toIsoOrNull(apiKey.lastRequest),
      expiresAt: toIsoOrNull(apiKey.expiresAt),
      createdAt: toIso(apiKey.createdAt),
      updatedAt: toIso(apiKey.updatedAt),
    }
  },

  list: async ({ context }: { context: Context }) => {
    const { apiKeys } = await auth.api.listApiKeys({
      headers: context.headers,
    })

    return apiKeys.map(toListItem)
  },

  // Better Auth answers NOT_FOUND for a key of another user.
  update: async ({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof apiKeyInput.update>
  }) => {
    const scope = await scopeToStore(context, input.scope)
    const apiKey = await auth.api.updateApiKey({
      headers: context.headers,
      body: { keyId: input.id, ...nameToStore(input.name), ...scope },
    })

    return toListItem(apiKey)
  },

  delete: async ({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof apiKeyInput.delete>
  }) => {
    const { success } = await auth.api.deleteApiKey({
      headers: context.headers,
      body: { keyId: input.id },
    })

    return { id: input.id, success }
  },

  search: async ({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof apiKeyInput.search>
  }) => {
    const { apiKeys } = await auth.api.listApiKeys({
      headers: context.headers,
    })

    const term = input.query.toLowerCase()
    return apiKeys
      .filter((apiKey) => apiKey.name?.toLowerCase().includes(term))
      .slice(0, input.limit)
      .map((apiKey) => ({
        id: apiKey.id,
        name: apiKey.name,
        prefix: apiKey.prefix,
      }))
  },
}
