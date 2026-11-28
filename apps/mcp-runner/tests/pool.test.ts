import { afterEach, describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { maskValues, RunnerError } from "@/pool"
import {
  closePools,
  createPool,
  fakeConfig,
  firstText,
  waitFor,
} from "./helpers"

afterEach(closePools)

const ID = "00000000-0000-4000-8000-000000000001"

async function rejection(promise: Promise<unknown>): Promise<RunnerError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof RunnerError) return error
    throw error
  }
  throw new Error("Expected a RunnerError")
}

describe("ServerPool", () => {
  test("starts a server on first use and lists its tools", async () => {
    const { pool } = await createPool()
    const tools = await pool.listTools(ID, fakeConfig())
    expect(tools.map((tool) => tool.name)).toContain("pid")
    const [state] = pool.states([ID])
    expect(state?.status).toBe("running")
    expect(state?.toolCount).toBe(tools.length)
    expect(state?.stderr).toContain("fake server: started")
  })

  test("two concurrent calls share one process", async () => {
    const { pool } = await createPool()
    const [a, b] = await Promise.all([
      pool.callTool(ID, fakeConfig(), "pid", {}),
      pool.callTool(ID, fakeConfig(), "pid", {}),
    ])
    expect(firstText(a)).toBe(firstText(b))
  })

  test("a new revision restarts the process", async () => {
    const { pool } = await createPool()
    const first = await pool.callTool(ID, fakeConfig(), "pid", {})
    const second = await pool.callTool(
      ID,
      fakeConfig({ revision: "r2" }),
      "pid",
      {}
    )
    expect(firstText(second)).not.toBe(firstText(first))
  })

  test("the child gets only its env, the paths and the caches", async () => {
    process.env.MCP_RUNNER_TOKEN = "unit-test-token-at-least-32-characters"
    const { pool, dataDir } = await createPool()
    const result = await pool.callTool(ID, fakeConfig(), "env", {})
    const env: unknown = JSON.parse(firstText(result))
    expect(env).toMatchObject({
      FAKE_TOKEN: "super-secret-value",
      HOME: join(dataDir, "servers", ID),
      UV_CACHE_DIR: join(dataDir, "cache", "uv"),
      npm_config_cache: join(dataDir, "cache", "npm"),
    })
    expect(env).not.toHaveProperty("MCP_RUNNER_TOKEN")
  })

  test("files written in the working folder survive a restart", async () => {
    const { pool, dataDir } = await createPool()
    await pool.callTool(ID, fakeConfig(), "write", {})
    await pool.stop(ID)
    await pool.callTool(ID, fakeConfig(), "pid", {})
    const kept = await readFile(
      join(dataDir, "servers", ID, "kept.txt"),
      "utf8"
    )
    expect(kept).toBe("kept")
  })

  test("relays content blocks and the error flag unchanged", async () => {
    const { pool } = await createPool()
    const image = await pool.callTool(ID, fakeConfig(), "image", {})
    expect(image.content).toEqual([
      { type: "image", data: "aGk=", mimeType: "image/png" },
    ])
    const failed = await pool.callTool(ID, fakeConfig(), "fail", {})
    expect(failed.isError).toBe(true)
    expect(firstText(failed)).toBe("it failed")
  })

  test("refuses a tool the server doesn't list", async () => {
    const { pool } = await createPool()
    const error = await rejection(pool.callTool(ID, fakeConfig(), "nope", {}))
    expect(error.code).toBe("UNKNOWN_TOOL")
    expect(error.message).toContain('"nope"')
  })

  test("a call timeout keeps the process", async () => {
    const { pool } = await createPool({ callTimeoutMs: 200 })
    const before = await pool.callTool(ID, fakeConfig(), "pid", {})
    const error = await rejection(
      pool.callTool(ID, fakeConfig(), "sleep", { ms: 2_000 })
    )
    expect(error.code).toBe("TIMEOUT")
    const after = await pool.callTool(ID, fakeConfig(), "pid", {})
    expect(firstText(after)).toBe(firstText(before))
  })

  test("a crash on start leaves it failed with the exit code and stderr", async () => {
    const { pool } = await createPool()
    const config = fakeConfig({ env: { FAKE_MODE: "crash" } })
    const error = await rejection(pool.listTools(ID, config))
    expect(error.code).toBe("START_FAILED")
    expect(error.message).toContain("exited with code 3")
    expect(error.stderr).toContain("fake server: crashing on purpose")
    const [state] = pool.states([ID])
    expect(state?.status).toBe("failed")
    expect(state?.failure).toContain("code 3")
  })

  test("a process that exits is failed, and the next call starts it again", async () => {
    const { pool } = await createPool()
    const before = await pool.callTool(ID, fakeConfig(), "pid", {})
    await pool.callTool(ID, fakeConfig(), "exit", {})
    await waitFor(() => pool.states([ID])[0]?.status === "failed")
    const [state] = pool.states([ID])
    expect(state?.failure).toContain("code 7")
    expect(state?.stderr).toContain("fake server: exiting")
    const after = await pool.callTool(ID, fakeConfig(), "pid", {})
    expect(firstText(after)).not.toBe(firstText(before))
  })

  test("stops an idle server", async () => {
    const { pool } = await createPool({ idleMs: 100 })
    await pool.listTools(ID, fakeConfig())
    await waitFor(() => pool.states([ID])[0]?.status === "stopped")
  })

  test("stop ends the process and an unknown id is stopped", async () => {
    const { pool } = await createPool()
    await pool.listTools(ID, fakeConfig())
    await pool.stop(ID)
    expect(pool.states([ID, "other"]).map((s) => s.status)).toEqual([
      "stopped",
      "stopped",
    ])
  })

  test("a start that fails names no env value", async () => {
    const { pool } = await createPool()
    const config = fakeConfig({
      command: "/nonexistent/super-secret-value",
    })
    const error = await rejection(pool.listTools(ID, config))
    expect(error.message).not.toContain("super-secret-value")
  })
})

describe("maskValues", () => {
  test("masks every value of four characters or more", () => {
    expect(maskValues("a abc secret", { A: "abc", B: "secret" })).toBe(
      "a abc ***"
    )
  })
})
