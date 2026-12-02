import { beforeEach, describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { mcpServerRow } from "@nonete/db/testing"
import pino from "pino"
import { fakeDb } from "#tests/fixtures/db"
import {
  createHostedExecutor,
  type HostedCaller,
} from "#v1/mcp-server/mcp/executor"
import {
  type RunnerClient,
  RunnerFailure,
  type RunnerServer,
} from "#v1/mcp-server/runner/client"

const admin: HostedCaller = {
  id: "admin-id",
  name: "Admin",
  role: "admin",
  organizations: null,
  personal: true,
  apiKeyId: "key-1",
}
const tickets = mcpServerRow({ userId: "admin-id" })

type Logged = { fields: Record<string, unknown>; message: string }

/** A logger that keeps every line it writes in `logged`. */
function recordingLogger(logged: Logged[]) {
  return pino(
    { level: "info" },
    {
      write(line: string) {
        const { msg, ...fields } = JSON.parse(line)
        logged.push({ fields, message: String(msg) })
      },
    }
  )
}

function fakeRunner(overrides: Partial<RunnerClient>): RunnerClient {
  return {
    tools: async () => [],
    call: async () => ({ content: [] }),
    stop: async () => {},
    states: async () => [],
    ...overrides,
  }
}

beforeEach(() => fakeDb.reset())

/** Queues the caller's own servers and no shared ones. */
function ownServers() {
  fakeDb.queue("query.mcpServer.findMany", [tickets])
  fakeDb.queue("select", [])
}

describe("hosted executor", () => {
  test("sends the owner's configuration under the caller's address", async () => {
    ownServers()
    const sent: RunnerServer[] = []
    const executor = createHostedExecutor({
      caller: admin,
      logger: pino({ level: "silent" }),
      runner: () =>
        fakeRunner({
          tools: async (server) => {
            sent.push(server)
            return [{ name: "list_tickets", inputSchema: { type: "object" } }]
          },
        }),
    })

    const outcome = await executor.tools("tickets")

    expect(outcome).toEqual({
      ok: true,
      address: "tickets",
      tools: [{ name: "list_tickets", inputSchema: { type: "object" } }],
    })
    expect(sent).toEqual([
      {
        id: tickets.id,
        name: "tickets",
        command: tickets.command,
        args: tickets.args,
        env: tickets.env,
      },
    ])
  })

  test("a key without personal resources nor organizations reaches none of the admin's servers", async () => {
    let asked = false
    const executor = createHostedExecutor({
      caller: { ...admin, organizations: [], personal: false },
      logger: pino({ level: "silent" }),
      runner: () =>
        fakeRunner({
          tools: async () => {
            asked = true
            return []
          },
        }),
    })

    const outcome = await executor.tools("tickets")

    expect(outcome.ok).toBe(false)
    expect(asked).toBe(false)
    expect(fakeDb.calls()).toEqual([])
  })

  test("an address the caller can't use reaches no runner", async () => {
    ownServers()
    let asked = false
    const executor = createHostedExecutor({
      caller: admin,
      logger: pino({ level: "silent" }),
      runner: () => {
        asked = true
        return fakeRunner({})
      },
    })

    const outcome = await executor.call({
      server: "equipo-docs/tickets",
      tool: "x",
      arguments: {},
    })

    expect(outcome.ok).toBe(false)
    if (!outcome.ok)
      expect(outcome.message).toContain(
        "doesn't exist or isn't shared with you"
      )
    expect(asked).toBe(false)
  })

  test("a start failure shows its reason and last stderr lines", async () => {
    ownServers()
    const executor = createHostedExecutor({
      caller: admin,
      logger: pino({ level: "silent" }),
      runner: () =>
        fakeRunner({
          tools: async () => {
            throw new RunnerFailure(
              "START_FAILED",
              'The server "tickets" failed to start',
              ["uvx: not found"]
            )
          },
        }),
    })

    const outcome = await executor.tools("tickets")

    expect(outcome.ok).toBe(false)
    if (!outcome.ok) {
      expect(outcome.message).toContain("failed to start")
      expect(outcome.message).toContain("uvx: not found")
    }
  })

  test("logs a call with the caller and the server, never its arguments or result", async () => {
    ownServers()
    const logged: Logged[] = []
    const result: CallToolResult = {
      content: [{ type: "text", text: "secret-result" }],
    }
    const executor = createHostedExecutor({
      caller: admin,
      logger: recordingLogger(logged),
      runner: () => fakeRunner({ call: async () => result }),
    })

    const outcome = await executor.call({
      server: "tickets",
      tool: "list_tickets",
      arguments: { password: "secret-argument" },
    })

    expect(outcome).toEqual({ ok: true, result })
    expect(logged).toHaveLength(1)
    expect(logged[0]?.fields).toMatchObject({
      userId: "admin-id",
      apiKeyId: "key-1",
      server: "tickets",
      ownerId: "admin-id",
      tool: "list_tickets",
      outcome: "ok",
    })
    expect(JSON.stringify(logged)).not.toContain("secret-")
  })

  test("a runner that doesn't answer is a message, logged with its code", async () => {
    ownServers()
    const logged: Logged[] = []
    const executor = createHostedExecutor({
      caller: admin,
      logger: recordingLogger(logged),
      runner: () =>
        fakeRunner({
          call: async () => {
            throw new RunnerFailure("UNREACHABLE", "down")
          },
        }),
    })

    const outcome = await executor.call({
      server: "tickets",
      tool: "t",
      arguments: {},
    })

    expect(outcome.ok).toBe(false)
    if (!outcome.ok)
      expect(outcome.message).toContain("MCP runner is not responding")
    expect(logged[0]?.fields.outcome).toBe("UNREACHABLE")
  })
})
