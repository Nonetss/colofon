import { originValidationResponse } from "@modelcontextprotocol/server"
import { createContext } from "@nonete/api/context"
import { appRouter } from "@nonete/api/router"
import {
  createHostedExecutor,
  createOpenApiExecutor,
  createSshExecutor,
  executeRequest,
  type HostedExecutor,
  mcpRunner,
  serveMcp,
  serveNotices,
} from "@nonete/api/server"
import { env } from "@nonete/env/server"
import { child } from "@nonete/logger"
import { createRouterClient } from "@orpc/server"
import { Hono } from "hono"
import type { AuthVariables } from "@/middlewares/auth"

// The documentation MCP (`/mcp`) and its notices endpoint (`/mcp/notices`), for agents. The session middleware has
// already turned an `x-api-key` header (or a session cookie) into the user;
// the tools then call the API's procedures as that user, so they see what the
// reader shows them, manage that user's repositories as the profile page does,
// edit the ones that user may edit, `request` sends with that user's secrets, the SSH tools reach the
// servers that user can use, `api_call` calls the APIs that user can use and
// `mcp_call` reaches the hosted MCP servers that user can use. Outside oRPC: MCP speaks its own JSON-RPC.

const publicUrl = new URL(env.CORS_ORIGIN)

// The same answer as the frontend's Markdown routes.
const UNAUTHORIZED_TEXT =
  "Inicia sesión o envía una API key en la cabecera x-api-key.\n"

/** The configuration tools' access, only an admin's. */
function adminAccessOf(
  role: string | null | undefined,
  hosted: HostedExecutor
) {
  if (role !== "admin") return undefined
  return { config: hosted.config, saveConfig: hosted.saveConfig }
}

/**
 * The id of the API key a request came with, for the secrets and SSH usage
 * logs, or null for a browser session. Better Auth's API-key plugin builds
 * the key's session with the key's id as the session id.
 */
function apiKeyIdOf(
  request: Request,
  session: AuthVariables["session"]
): string | null {
  if (!request.headers.has("x-api-key") || session === null) return null
  return session.id
}

const hostedLogger = child({ module: "hosted-mcp" })

const router = new Hono<{ Variables: AuthVariables }>()

router.all("/mcp", async (c) => {
  // A browser page on another site can't drive the tools with the cookie.
  const rejected = originValidationResponse(c.req.raw, [publicUrl.hostname])
  if (rejected) return rejected

  const user = c.get("user")
  if (!user)
    return c.text(UNAUTHORIZED_TEXT, 401, { "cache-control": "no-store" })

  const context = await createContext({
    context: c,
    request: c.get("requestScope"),
  })
  const client = createRouterClient(appRouter, { context })
  const apiKeyId = apiKeyIdOf(c.req.raw, c.get("session"))
  const hosted = createHostedExecutor({
    caller: { id: user.id, name: user.name, role: user.role, apiKeyId },
    runner: mcpRunner,
    logger: hostedLogger,
  })
  return serveMcp(c.req.raw, {
    docs: client.v1.docs,
    skills: client.v1.skills,
    secrets: {
      list: client.v1.secret.list,
      request: (input) => executeRequest({ userId: user.id, apiKeyId }, input),
    },
    ssh: {
      servers: client.v1.sshServer.list,
      groups: client.v1.sshGroup.list,
      credentials: client.v1.sshCredential.list,
      executor: createSshExecutor({ userId: user.id, apiKeyId }),
    },
    openapi: {
      list: client.v1.openApi.list,
      executor: createOpenApiExecutor(user.id),
    },
    content: client.v1.content,
    editing: client.v1.contentEditing,
    credentials: client.v1.gitCredential,
    notice: client.v1.notice,
    hosted: {
      list: client.v1.mcpServer.available,
      tools: hosted.tools,
      call: hosted.call,
      admin: adminAccessOf(user.role, hosted),
    },
    origin: publicUrl.origin,
  })
})

// `POST /mcp/notices`, for the Claude Code hook that brings the caller's
// notices when a session opens and with every message: the same key, Origin check and 401 as `/mcp`,
// and the caller's pending notices taken through `v1.notice.take`.
router.post("/mcp/notices", async (c) => {
  const rejected = originValidationResponse(c.req.raw, [publicUrl.hostname])
  if (rejected) return rejected

  const user = c.get("user")
  if (!user)
    return c.text(UNAUTHORIZED_TEXT, 401, { "cache-control": "no-store" })

  const context = await createContext({
    context: c,
    request: c.get("requestScope"),
  })
  const client = createRouterClient(appRouter, { context })
  return serveNotices(() => client.v1.notice.take())
})

export default router
