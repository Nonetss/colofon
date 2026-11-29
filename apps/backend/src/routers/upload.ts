import { serveUpload } from "@nonete/api/server"
import { Hono } from "hono"

// The bytes of an `api_upload` call. Authenticated by the single-use ticket
// in its header, not by a session or API key: the agent runs it with `curl`.

/**
 * Seconds the connection may sit idle (Bun's maximum), so waiting on the API
 * outlasts the server's 10 s default.
 */
const IDLE_TIMEOUT_S = 255

type Bindings = Pick<ReturnType<typeof Bun.serve>, "timeout">

const router = new Hono<{ Bindings: Bindings }>()

router.all("/mcp/upload", (c) => {
  c.env.timeout(c.req.raw, IDLE_TIMEOUT_S)
  return serveUpload(c.req.raw)
})

export default router
