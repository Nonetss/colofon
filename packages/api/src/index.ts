import type { AppAction, AppResource } from "@nonete/auth/permissions"
import { type AnyProcedure, defineMeta, os } from "@orpc/server"

import type { Context } from "#context"
import { errorMap, errors } from "#errors"
import { API_KEY_HEADER } from "#lib/auth/api-key-gate"
import { userHasOrganizationPermission } from "#lib/auth/permissions"
import {
  isLimited,
  type KeyPermission,
  scopeAllows,
} from "#shared/api-keys/scope"

/**
 * Who a procedure lets through. Declared by the builder that creates the
 * procedure, never by hand — that is what keeps it in sync with the
 * middleware actually enforcing it.
 */
export type AppAccess =
  | "public"
  | "protected"
  | "session"
  | "admin"
  | "admin-session"
  | "cron"

/**
 * How a procedure takes part in cron scheduling. The two forms are mutually
 * exclusive:
 *
 * - `{ eligible: true }` — an admin may schedule it from `/crons`.
 * - `{ schedule: "<UTC cron expression>", name?, description? }` — the code
 *   schedules it. `name` defaults to the procedure key and `description` to
 *   its route description. The backend syncs it into a read-only `code` job
 *   at startup; it runs as the seed administrator (`ADMIN_EMAIL`) — or with
 *   no user when that account doesn't exist — with an empty input, and nobody
 *   can edit, pause or trigger it.
 */
export type CronMeta =
  | { eligible: true; schedule?: never }
  | {
      schedule: string
      /** Job name shown in `/crons`; defaults to the procedure key. */
      name?: string
      /** Job description; defaults to the route description or summary. */
      description?: string
      eligible?: never
    }

// One meta plugin per concern; a later call replaces the earlier value, which
// is how each builder's `access` overrides the one it was built from.
const [accessMeta, getAccessMeta] = defineMeta(
  "access",
  (incoming: AppAccess) => incoming
)

/** Who a procedure lets through, as stamped by its builder. */
export { getAccessMeta }

/**
 * What a procedure needs from a limited API key: `docs` for reading the
 * documentation, which every key may do, or one permission of the key
 * catalog. A limited key is refused by a procedure without it.
 */
export type KeyAccess = "docs" | KeyPermission

const [keyAccess, getKeyAccessMeta] = defineMeta(
  "keyAccess",
  (incoming: KeyAccess) => incoming
)

/**
 * What a limited API key needs to call a procedure, declared next to its
 * `openapi(...)`: `.meta(openapi({...}), keyAccess("ssh:run"))`.
 */
export { getKeyAccessMeta, keyAccess }

const KEY_FORBIDDEN = "Esta API key no tiene permiso para esta operación"

/**
 * Refuses a request whose API key is limited and lacks what `procedure`
 * needs: the `admin` permission for an admin-only procedure, otherwise the
 * procedure's `keyAccess`. Browser sessions and unlimited keys pass.
 */
function assertKeyAllows(
  context: Context,
  procedure: AnyProcedure,
  adminOnly: boolean
) {
  if (context.apiKey === undefined) return
  const { scope } = context.apiKey
  if (!isLimited(scope)) return
  if (adminOnly) {
    if (scopeAllows(scope, "admin")) return
    throw errors.FORBIDDEN({ message: KEY_FORBIDDEN })
  }
  const access = getKeyAccessMeta(procedure)
  if (access === "docs") return
  if (access !== undefined && scopeAllows(scope, access)) return
  throw errors.FORBIDDEN({ message: KEY_FORBIDDEN })
}

/** Cron eligibility or a code-declared schedule: `.meta(cronMeta({...}))`. */
export const [cronMeta, getCronMeta] = defineMeta(
  "cron",
  (incoming: CronMeta) => incoming
)

export const o = os.$context<Context>().errors(errorMap)

export const publicProcedure = o.meta(accessMeta("public"))

// Named functions, so an error's stack trace names the middleware
// (`requireAuth`) instead of an anonymous arrow.
const requireAuth = o.middleware(async function requireAuth({
  context,
  procedure,
  next,
}) {
  if (!context.user) {
    throw errors.UNAUTHORIZED()
  }
  assertKeyAllows(context, procedure, false)
  return next({
    context: {
      ...context,
      user: context.user,
      session: context.session,
    },
  })
})

export const protectedProcedure = publicProcedure
  .use(requireAuth)
  .meta(accessMeta("protected"))

const requireSignInSession = o.middleware(async function requireSignInSession({
  context,
  next,
}) {
  if (!context.user) {
    throw errors.UNAUTHORIZED()
  }
  // Better Auth turns an API key into a session that looks like a sign-in,
  // and the key wins over a cookie sent with it, so the header decides.
  if (context.headers.has(API_KEY_HEADER)) {
    throw errors.FORBIDDEN({
      message: "Esta operación solo está disponible desde la web",
    })
  }
  return next({
    context: {
      ...context,
      user: context.user,
      session: context.session,
    },
  })
})

/**
 * A signed-in user acting from the browser: like `protectedProcedure`, but a
 * request that carries an API key is `FORBIDDEN`. For what an agent holding
 * a key must not do, such as managing the secrets it can use.
 */
export const sessionProcedure = publicProcedure
  .use(requireSignInSession)
  .meta(accessMeta("session"))

const requireAdmin = o.middleware(async function requireAdmin({
  context,
  procedure,
  next,
}) {
  if (!context.user) {
    throw errors.UNAUTHORIZED()
  }
  if (context.user.role !== "admin") {
    throw errors.FORBIDDEN()
  }
  assertKeyAllows(context, procedure, true)
  return next({
    context: {
      ...context,
      user: context.user,
      session: context.session,
    },
  })
})

const requireAdminSession = o.middleware(async function requireAdminSession({
  context,
  next,
}) {
  if (!context.user) {
    throw errors.UNAUTHORIZED()
  }
  if (context.headers.has(API_KEY_HEADER)) {
    throw errors.FORBIDDEN({
      message: "Esta operación solo está disponible desde la web",
    })
  }
  if (context.user.role !== "admin") {
    throw errors.FORBIDDEN()
  }
  return next({
    context: {
      ...context,
      user: context.user,
      session: context.session,
    },
  })
})

export const adminProcedure = publicProcedure
  .use(requireAdmin)
  .meta(accessMeta("admin"))

/**
 * An admin acting from the browser: `sessionProcedure`'s rules plus the
 * admin role. For what only an admin may do and an agent holding their key
 * must not do over REST or RPC, such as installing the hosted MCP servers
 * (`v1.mcpServer`; the MCP's `mcp_save_config` is where a key may).
 */
export const adminSessionProcedure = publicProcedure
  .use(requireAdminSession)
  .meta(accessMeta("admin-session"))

function requirePermission<Resource extends AppResource>(
  resource: Resource,
  action: AppAction<Resource>
) {
  return o.middleware(async function requirePermission({
    context,
    procedure,
    next,
  }) {
    if (!context.user || !context.session) {
      throw errors.UNAUTHORIZED()
    }
    assertKeyAllows(context, procedure, false)

    if (context.user.role !== "admin") {
      const organizationId = context.session.activeOrganizationId
      if (!organizationId) {
        throw errors.FORBIDDEN({
          message: "An active organization is required",
        })
      }

      const allowed = await userHasOrganizationPermission({
        organizationId,
        headers: context.headers,
        resource,
        action,
      })
      if (!allowed) {
        throw errors.FORBIDDEN()
      }
    }

    return next({
      context: {
        ...context,
        user: context.user,
        session: context.session,
      },
    })
  })
}

/**
 * Organization-scoped application authorization. Add resources and actions to
 * `appStatements`, then build a procedure with
 * `permissionProcedure("resource", "action")`.
 *
 * Global admins bypass the organization check. Every other user must have an
 * active organization and the requested permission in that organization.
 */
export function permissionProcedure<Resource extends AppResource>(
  resource: Resource,
  action: AppAction<Resource>
) {
  return publicProcedure
    .use(requirePermission(resource, action))
    .meta(accessMeta("admin"))
}

const requireCron = o.middleware(async function requireCron({ context, next }) {
  if (!context.cron) {
    throw errors.FORBIDDEN({ message: "This endpoint is cron-only" })
  }
  return next({ context })
})

/** Cron-only procedures — reachable solely with a scheduler-marked context. */
export const cronProcedure = publicProcedure
  .use(requireCron)
  .meta(accessMeta("cron"))
