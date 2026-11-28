import { timingSafeEqual } from "node:crypto"
import { Hono } from "hono"
import type { ContentfulStatusCode } from "hono/utils/http-status"
import { z } from "zod"
import { RunnerError, type RunnerErrorCode, type ServerPool } from "@/pool"

// The runner's internal API, for the backend alone: every route but
// `/health` needs the shared token (none passes while it is unset), and every route about a server takes its
// configuration in the body. Answers are JSON; errors are
// `{ error: { code, message, stderr } }`.

const serverId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/)

const serverConfig = z.object({
  name: z.string().min(1).max(200),
  revision: z.string().min(1).max(200),
  command: z.string().min(1),
  args: z.array(z.string()),
  env: z.record(z.string(), z.string()),
})

const toolsBody = z.object({ config: serverConfig })

const callBody = z.object({
  config: serverConfig,
  tool: z.string().min(1),
  arguments: z.record(z.string(), z.unknown()).default({}),
})

const statesBody = z.object({ ids: z.array(serverId).max(500) })

const STATUS_BY_CODE: Record<RunnerErrorCode, ContentfulStatusCode> = {
  START_FAILED: 502,
  TIMEOUT: 504,
  UNKNOWN_TOOL: 404,
  CALL_FAILED: 502,
}

/**
 * Whether the request's bearer token is `token`, compared in constant time.
 * Without a configured token no request has it.
 */
function hasToken(
  header: string | undefined,
  token: string | undefined
): boolean {
  if (header === undefined || token === undefined) return false
  const expected = Buffer.from(`Bearer ${token}`, "utf8")
  const given = Buffer.from(header, "utf8")
  if (given.length !== expected.length) return false
  return timingSafeEqual(given, expected)
}

function errorBody(code: string, message: string, stderr: string[] = []) {
  return { error: { code, message, stderr } }
}

export function createApp({
  pool,
  token,
}: {
  pool: ServerPool
  token: string | undefined
}) {
  const app = new Hono()

  app.get("/health", (c) => c.text("ok"))

  app.use("*", async (c, next) => {
    if (!hasToken(c.req.header("authorization"), token)) {
      return c.json(errorBody("UNAUTHORIZED", "Missing or wrong token"), 401)
    }
    await next()
  })

  app.onError((error, c) => {
    if (error instanceof RunnerError) {
      return c.json(
        errorBody(error.code, error.message, error.stderr),
        STATUS_BY_CODE[error.code]
      )
    }
    if (error instanceof z.ZodError) {
      return c.json(errorBody("INVALID_REQUEST", z.prettifyError(error)), 400)
    }
    return c.json(errorBody("INTERNAL", "Unexpected runner error"), 500)
  })

  app.post("/servers/:id/tools", async (c) => {
    const id = serverId.parse(c.req.param("id"))
    const { config } = toolsBody.parse(await c.req.json())
    const tools = await pool.listTools(id, config)
    return c.json({ tools })
  })

  app.post("/servers/:id/call", async (c) => {
    const id = serverId.parse(c.req.param("id"))
    const body = callBody.parse(await c.req.json())
    const result = await pool.callTool(
      id,
      body.config,
      body.tool,
      body.arguments
    )
    return c.json({ result })
  })

  app.post("/servers/:id/stop", async (c) => {
    const id = serverId.parse(c.req.param("id"))
    await pool.stop(id)
    return c.json({ stopped: true })
  })

  app.post("/states", async (c) => {
    const { ids } = statesBody.parse(await c.req.json())
    return c.json({ states: pool.states(ids) })
  })

  return app
}
