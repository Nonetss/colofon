import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import pino from "pino"
import { type PoolOptions, type ServerConfig, ServerPool } from "@/pool"

/** The fake stdio server the tests start through the pool. */
export const FAKE_SERVER = resolve(import.meta.dir, "fixtures/fake-server.ts")

export function fakeConfig(
  overrides: Partial<ServerConfig> = {}
): ServerConfig {
  return {
    name: "fake",
    revision: "r1",
    command: process.execPath,
    args: [FAKE_SERVER],
    env: { FAKE_TOKEN: "super-secret-value" },
    ...overrides,
  }
}

const opened: { pool: ServerPool; dataDir: string }[] = []

/** A pool in a fresh temporary data folder, stopped by `closePools`. */
export async function createPool(
  overrides: Partial<PoolOptions> = {}
): Promise<{ pool: ServerPool; dataDir: string }> {
  const dataDir = await mkdtemp(join(tmpdir(), "mcp-runner-test-"))
  const pool = new ServerPool({
    dataDir,
    path: "/usr/local/bin:/usr/bin:/bin",
    idleMs: 60_000,
    startTimeoutMs: 20_000,
    callTimeoutMs: 10_000,
    listTimeoutMs: 10_000,
    logger: pino({ level: "silent" }),
    ...overrides,
  })
  const created = { pool, dataDir }
  opened.push(created)
  return created
}

export async function closePools() {
  for (const { pool, dataDir } of opened.splice(0)) {
    await pool.stopAll()
    await rm(dataDir, { recursive: true, force: true })
  }
}

/** The text of a call result's first content block. */
export function firstText(result: { content: unknown[] }): string {
  const [block] = result.content
  if (
    typeof block === "object" &&
    block !== null &&
    "type" in block &&
    block.type === "text" &&
    "text" in block &&
    typeof block.text === "string"
  ) {
    return block.text
  }
  throw new Error("The result has no text block")
}

/** Waits until `check` holds, polling every 20 ms for up to `ms`. */
export async function waitFor(check: () => boolean, ms = 5_000) {
  const deadline = Date.now() + ms
  while (!check()) {
    if (Date.now() > deadline) throw new Error("Timed out waiting")
    await Bun.sleep(20)
  }
}
