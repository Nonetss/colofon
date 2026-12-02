import { beforeEach, describe, expect, test } from "bun:test"
import { mcpServerRow, stepArgs } from "@nonete/db/testing"
import pino from "pino"
import { fakeDb } from "#tests/fixtures/db"
import {
  createHostedExecutor,
  type HostedCaller,
} from "#v1/mcp-server/mcp/executor"
import type { RunnerClient } from "#v1/mcp-server/runner/client"

const admin: HostedCaller = {
  id: "admin-id",
  name: "Admin",
  role: "admin",
  organizations: null,
  personal: true,
  apiKeyId: "key-1",
}

const tickets = mcpServerRow({
  userId: "admin-id",
  name: "tickets",
  command: "uvx",
  args: ["tickets-mcp"],
  env: { TICKETS_TOKEN: "s3cret-token" },
})

const logged: string[] = []
const stopped: string[] = []

const runner: RunnerClient = {
  tools: async () => [],
  call: async () => ({ content: [] }),
  stop: async (id) => {
    stopped.push(id)
  },
  states: async () => [],
}

function executorFor(caller: HostedCaller) {
  const logger = pino(
    { level: "info" },
    {
      write(line: string) {
        logged.push(line)
      },
    }
  )
  return createHostedExecutor({ caller, runner: () => runner, logger })
}

function noWrites() {
  expect(fakeDb.calls("insert")).toEqual([])
  expect(fakeDb.calls("update")).toEqual([])
  expect(fakeDb.calls("delete")).toEqual([])
}

beforeEach(() => {
  fakeDb.reset()
  logged.length = 0
  stopped.length = 0
})

describe("hosted executor: configuration", () => {
  test("a user who is not an admin neither reads nor writes", async () => {
    const executor = executorFor({ ...admin, role: "user" })

    const read = await executor.config()
    const saved = await executor.saveConfig('{"mcpServers": {}}')

    expect(read).toMatchObject({ ok: false })
    expect(saved).toMatchObject({ ok: false })
    noWrites()
  })

  test("reads the configuration with the env values masked", async () => {
    fakeDb.queue("query.mcpServer.findMany", [tickets])

    const read = await executorFor(admin).config()

    if (!read.ok) throw new Error(read.message)
    expect(JSON.parse(read.config)).toEqual({
      mcpServers: {
        tickets: {
          command: "uvx",
          args: ["tickets-mcp"],
          env: { TICKETS_TOKEN: "***" },
        },
      },
    })
  })

  test("an invalid configuration stores nothing and says why", async () => {
    const saved = await executorFor(admin).saveConfig("{")

    expect(saved).toMatchObject({
      ok: false,
      message: expect.stringContaining("El JSON no es válido"),
    })
    noWrites()
  })

  test("saving what was read plus a server keeps the stored token", async () => {
    fakeDb.queue("query.mcpServer.findMany", [tickets])
    fakeDb.queue("insert", undefined)
    const config = JSON.stringify({
      mcpServers: {
        tickets: {
          command: "uvx",
          args: ["tickets-mcp"],
          env: { TICKETS_TOKEN: "***" },
        },
        fs: { command: "npx", args: ["fs-mcp"] },
      },
    })

    const saved = await executorFor(admin).saveConfig(config)

    expect(saved).toEqual({
      ok: true,
      added: ["fs"],
      changed: [],
      removed: [],
    })
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("says what changed and what was removed, and stops the removed", async () => {
    const git = mcpServerRow({
      id: "00000000-0000-4000-8000-000000000009",
      userId: "admin-id",
      name: "git",
    })
    fakeDb.queue("query.mcpServer.findMany", [tickets, git])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("update", undefined)
    const config = JSON.stringify({
      mcpServers: {
        tickets: {
          command: "uvx",
          args: ["tickets-mcp@2"],
          env: { TICKETS_TOKEN: "***" },
        },
      },
    })

    const saved = await executorFor(admin).saveConfig(config)

    expect(saved).toEqual({
      ok: true,
      added: [],
      changed: ["tickets"],
      removed: ["git"],
    })
    expect(stopped).toEqual([git.id])
    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toMatchObject({
      env: { TICKETS_TOKEN: "s3cret-token" },
    })
  })

  test("a masked value with nothing stored stores nothing", async () => {
    fakeDb.queue("query.mcpServer.findMany", [])
    const config =
      '{"mcpServers": {"fs": {"command": "npx", "env": {"TOKEN": "***"}}}}'

    const saved = await executorFor(admin).saveConfig(config)

    expect(saved).toMatchObject({
      ok: false,
      message: expect.stringContaining("env.TOKEN"),
    })
    noWrites()
  })

  test("logs who saved and which servers, never arguments or env", async () => {
    fakeDb.queue("query.mcpServer.findMany", [])
    fakeDb.queue("insert", undefined)
    const config =
      '{"mcpServers": {"fs": {"command": "npx", "args": ["secret-arg"], "env": {"TOKEN": "s3cret-value"}}}}'

    await executorFor(admin).saveConfig(config)

    expect(logged).toHaveLength(1)
    const [line = ""] = logged
    expect(JSON.parse(line)).toMatchObject({
      userId: "admin-id",
      apiKeyId: "key-1",
      added: ["fs"],
    })
    expect(line).not.toContain("secret-arg")
    expect(line).not.toContain("s3cret-value")
  })
})
