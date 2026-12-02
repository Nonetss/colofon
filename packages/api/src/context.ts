import type { auth } from "@nonete/auth"
import {
  getLogger,
  LOGGER_CONTEXT_SYMBOL,
  type LoggerContext,
} from "@orpc/pino"
import type { Context as HonoContext } from "hono"
import type { Logger } from "pino"
import { API_KEY_HEADER } from "#lib/auth/api-key-gate"
import { loadRequestApiKey, type RequestApiKey } from "#shared/api-keys/request"

/**
 * Id and logger the backend's request logger assigns to every HTTP request.
 * The logger already carries the id, so every line it writes can be joined
 * with the request's "request completed" entry.
 */
export type RequestScope = {
  id: string
  logger: Logger
}

export type CreateContextOptions = {
  context: HonoContext
  request: RequestScope
}

/**
 * Request context. `requestId` exists only on HTTP-built contexts. `cron` is
 * set only by the in-process scheduler; `createContext()` never populates it,
 * so HTTP-built contexts stay cron-free.
 *
 * The request logger is deliberately not part of this type: the builders'
 * middlewares spread the context, so a `unique symbol` key here would reach
 * every router's emitted declarations, where it can't be named. It travels at
 * runtime under `LOGGER_CONTEXT_SYMBOL` instead (see `HttpContext`) and is
 * read with `getRequestLogger`.
 */
export interface Context {
  user: typeof auth.$Infer.Session.user | null
  session: typeof auth.$Infer.Session.session | null
  headers: Headers
  requestId?: string
  cron?: { jobId: string; jobName: string }
  /**
   * The API key the request came with and its scope; absent for a browser
   * session, a cron run, or a request without a user.
   */
  apiKey?: RequestApiKey
  /**
   * Headers added to the HTTP response, set by the backend's
   * `ResponseHeadersHandlerPlugin`; absent outside HTTP (cron, tests).
   */
  resHeaders?: Headers
}

/**
 * The key a request came with. Better Auth builds a key's session with the
 * key's id as the session id, and a key wins over a cookie sent with it, so
 * the header decides.
 */
async function apiKeyOf(
  headers: Headers,
  session: Context["session"]
): Promise<{ apiKey?: RequestApiKey }> {
  if (session === null || !headers.has(API_KEY_HEADER)) return {}
  return { apiKey: await loadRequestApiKey(session.id) }
}

/** What `createContext` builds: a `Context` that also carries the logger. */
export type HttpContext = Context & LoggerContext

export async function createContext({
  context,
  request,
}: CreateContextOptions): Promise<HttpContext> {
  const user = (context.get("user") ?? null) as Context["user"]
  const session = (context.get("session") ?? null) as Context["session"]
  const headers = context.req.raw.headers
  const apiKey = await apiKeyOf(headers, session)

  return {
    user,
    session,
    ...apiKey,
    headers,
    requestId: request.id,
    // Read by `PinoHandlerPlugin` and by `getRequestLogger`.
    [LOGGER_CONTEXT_SYMBOL]: request.logger,
  }
}

/**
 * The logger of the HTTP request a procedure is serving, already bound to its
 * request id and procedure path. `undefined` outside HTTP (cron runs).
 */
export function getRequestLogger(context: Context): Logger | undefined {
  const withLogger: HttpContext = context
  return getLogger(withLogger)
}
