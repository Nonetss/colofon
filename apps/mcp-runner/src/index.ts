import { resolve } from "node:path"
import { env } from "@nonete/env/mcp-runner"
import { createLogger } from "@nonete/logger/factory"
import { createApp } from "@/app"
import { ServerPool } from "@/pool"

/** The port the backend reaches the runner on (`MCP_RUNNER_URL`). */
const PORT = 3100

const MINUTE_MS = 60_000

/** Below Docker's default 10 s stop grace period. */
const SHUTDOWN_TIMEOUT_MS = 8_000

/** The `PATH` the image gives the runner, or the usual one. */
function serverPath(): string {
  const path = process.env.PATH
  if (path === undefined || path === "") {
    return "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
  }
  return path
}

const logger = createLogger({
  service: "mcp-runner",
  level: env.LOG_LEVEL,
  production: env.NODE_ENV === "production",
})

// `bun --hot` re-runs this module on every change: the pool and the signal
// handlers live on globalThis so the running servers survive a reload and
// only the routes are swapped.
declare global {
  var __mcpRunnerPool: ServerPool | undefined
  var __mcpRunnerServer: ReturnType<typeof Bun.serve> | undefined
}

function pool(): ServerPool {
  const existing = globalThis.__mcpRunnerPool
  if (existing) return existing
  const created = new ServerPool({
    dataDir: resolve(process.cwd(), ".data"),
    path: serverPath(),
    idleMs: 15 * MINUTE_MS,
    startTimeoutMs: 2 * MINUTE_MS,
    callTimeoutMs: 2 * MINUTE_MS,
    listTimeoutMs: 30_000,
    logger,
  })
  globalThis.__mcpRunnerPool = created
  registerShutdown(created)
  return created
}

function registerShutdown(servers: ServerPool) {
  const shutdown = async (signal: NodeJS.Signals) => {
    logger.info({ signal }, "shutting down")
    setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS)
    await globalThis.__mcpRunnerServer?.stop()
    await servers.stopAll()
    process.exit(0)
  }
  process.once("SIGINT", shutdown)
  process.once("SIGTERM", shutdown)
}

const app = createApp({ pool: pool(), token: env.MCP_RUNNER_TOKEN })

globalThis.__mcpRunnerServer = Bun.serve({
  id: "mcp-runner",
  port: PORT,
  fetch: app.fetch,
})

logger.info({ port: PORT }, "mcp runner listening")
if (env.MCP_RUNNER_TOKEN === undefined) {
  logger.warn("MCP_RUNNER_TOKEN is not set: every request will be refused")
}
