import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test"
import {
  type McpServerRow,
  mcpServerRow,
  memberRow,
  organizationRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import {
  adminContext,
  apiKeyContext,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { mcpServerHandler } from "#v1/mcp-server/handler"
import { mcpServerRouter } from "#v1/mcp-server/router"

const fetchSpy = spyOn(globalThis, "fetch")
afterAll(() => fetchSpy.mockRestore())

const ADMIN_ID = "admin-id"
const context = adminContext()

const tickets = mcpServerRow({ userId: ADMIN_ID })
const git = mcpServerRow({
  id: "00000000-0000-4000-8000-0000000000b2",
  userId: ADMIN_ID,
  name: "git",
  command: "npx",
  args: ["-y", "git-mcp"],
  env: {},
})

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

function withShares(row: McpServerRow, organizations: (typeof equipo)[] = []) {
  return {
    ...row,
    shares: organizations.map((organization) => ({ organization })),
  }
}

function noWrites() {
  expect(fakeDb.calls("insert")).toEqual([])
  expect(fakeDb.calls("update")).toEqual([])
  expect(fakeDb.calls("delete")).toEqual([])
  expect(fakeDb.calls("transaction")).toEqual([])
}

/** The paths the runner was asked for, in order. */
function runnerPaths(): string[] {
  return fetchSpy.mock.calls.map(([url]) => new URL(String(url)).pathname)
}

/** The runner's next answer: each test asks it at most once. */
function runnerAnswers(body: unknown) {
  fetchSpy.mockResolvedValue(Response.json(body))
}

function runnerDown() {
  fetchSpy.mockRejectedValue(new TypeError("connection refused"))
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  testEnv.MCP_RUNNER_URL = "http://runner:3100"
  testEnv.MCP_RUNNER_TOKEN = "t".repeat(32)
  fetchSpy.mockReset()
  runnerAnswers({ stopped: true })
})

describe("mcpServer.status", () => {
  test("is on with the runner configured, off without its token", () => {
    expect(mcpServerHandler.status()).toEqual({ enabled: true })
    testEnv.MCP_RUNNER_TOKEN = undefined
    expect(mcpServerHandler.status()).toEqual({ enabled: false })
  })
})

describe("access", () => {
  test("a non-admin can't read or save the configuration", async () => {
    await expectErrorCode(
      call(mcpServerRouter.config, undefined, { context: userContext() }),
      "FORBIDDEN"
    )
    await expectErrorCode(
      call(
        mcpServerRouter.saveConfig,
        { config: '{"mcpServers": {}}' },
        { context: userContext() }
      ),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("an admin's API key can't save it", async () => {
    const withKey = adminContext()
    withKey.headers.set("x-api-key", "colofon_test-key")
    await expectErrorCode(
      call(
        mcpServerRouter.saveConfig,
        { config: '{"mcpServers": {}}' },
        { context: withKey }
      ),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("an admin's API key can't list a server's tools", async () => {
    const withKey = adminContext()
    withKey.headers.set("x-api-key", "colofon_test-key")
    await expectErrorCode(
      call(mcpServerRouter.tools, { id: tickets.id }, { context: withKey }),
      "FORBIDDEN"
    )
    expect(runnerPaths()).toEqual([])
  })

  test("without the runner every procedure but status is SERVICE_UNAVAILABLE", async () => {
    testEnv.MCP_RUNNER_URL = undefined
    await expectErrorCode(
      mcpServerHandler.config({ context }),
      "SERVICE_UNAVAILABLE"
    )
    await expectErrorCode(
      mcpServerHandler.saveConfig({ context, input: { config: "{}" } }),
      "SERVICE_UNAVAILABLE"
    )
    await expectErrorCode(
      mcpServerHandler.available({ context: apiKeyContext() }),
      "SERVICE_UNAVAILABLE"
    )
    noWrites()
  })
})

describe("mcpServer.config", () => {
  test("writes the caller's servers under mcpServers", async () => {
    fakeDb.queue("query.mcpServer.findMany", [git, tickets])
    const { config } = await mcpServerHandler.config({ context })
    expect(JSON.parse(config)).toEqual({
      mcpServers: {
        tickets: {
          command: tickets.command,
          args: tickets.args,
          env: tickets.env,
        },
        git: { command: "npx", args: ["-y", "git-mcp"] },
      },
    })
  })
})

describe("mcpServer.saveConfig", () => {
  test("refuses an invalid configuration with its problem and writes nothing", async () => {
    const config =
      '{"mcpServers": {"remote": {"type": "http", "url": "https://x"}}}'
    const error = await mcpServerHandler
      .saveConfig({ context, input: { config } })
      .then(
        () => null,
        (thrown: unknown) => thrown
      )
    expect(error).toMatchObject({
      code: "BAD_REQUEST",
      message: expect.stringContaining("«remote» es un servidor remoto"),
    })
    noWrites()
  })

  test("replaces the set: deletes the missing, updates the changed, inserts the new", async () => {
    fakeDb.queue("query.mcpServer.findMany", [tickets, git])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("update", undefined)
    fakeDb.queue("insert", undefined)
    const config = JSON.stringify({
      servers: {
        git: { command: "npx", args: ["-y", "git-mcp@2"] },
        fs: { command: "npx", args: ["fs-mcp"], env: { ROOT: "/data" } },
      },
    })

    const saved = await mcpServerHandler.saveConfig({
      context,
      input: { config },
    })

    expect(JSON.parse(saved.config)).toEqual({
      mcpServers: {
        fs: { command: "npx", args: ["fs-mcp"], env: { ROOT: "/data" } },
        git: { command: "npx", args: ["-y", "git-mcp@2"] },
      },
    })
    expect(fakeDb.calls().map((each) => each.op)).toEqual([
      "query.mcpServer.findMany",
      "transaction",
      "delete",
      "update",
      "insert",
    ])
    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update")
    expect(stepArgs(update, "set")[0]).toEqual({
      command: "npx",
      args: ["-y", "git-mcp@2"],
      env: {},
    })
    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert")
    expect(stepArgs(insert, "values")[0]).toEqual({
      userId: ADMIN_ID,
      name: "fs",
      command: "npx",
      args: ["fs-mcp"],
      env: { ROOT: "/data" },
    })
    expect(runnerPaths()).toEqual([`/servers/${tickets.id}/stop`])
  })

  test("leaves an unchanged server alone", async () => {
    fakeDb.queue("query.mcpServer.findMany", [tickets])
    const config = JSON.stringify({
      mcpServers: {
        tickets: {
          command: tickets.command,
          args: tickets.args,
          env: tickets.env,
        },
      },
    })
    await mcpServerHandler.saveConfig({ context, input: { config } })
    expect(fakeDb.calls("update")).toEqual([])
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("saves even when the runner is down", async () => {
    runnerDown()
    fakeDb.queue("query.mcpServer.findMany", [tickets])
    fakeDb.queue("delete", undefined)
    await mcpServerHandler.saveConfig({
      context,
      input: { config: '{"mcpServers": {}}' },
    })
    expect(fakeDb.calls("delete")).toHaveLength(1)
  })
})

describe("mcpServer.list", () => {
  test("returns each server with its shares and its state", async () => {
    fakeDb.queue("query.mcpServer.findMany", [withShares(tickets, [equipo])])
    runnerAnswers({
      states: [
        {
          id: tickets.id,
          status: "failed",
          startedAt: null,
          toolCount: null,
          failure: "the process exited with code 1",
          stderr: ["uvx: package not found"],
        },
      ],
    })

    const list = await mcpServerHandler.list({ context })

    expect(list).toEqual({
      runnerReachable: true,
      servers: [
        {
          id: tickets.id,
          name: "tickets",
          command: "uvx",
          organizations: [
            { id: equipo.id, name: "Equipo docs", slug: "equipo-docs" },
          ],
          state: {
            status: "failed",
            startedAt: null,
            toolCount: null,
            failure: "the process exited with code 1",
            stderr: ["uvx: package not found"],
          },
          updatedAt: tickets.updatedAt.toISOString(),
        },
      ],
    })
    expect(JSON.stringify(list)).not.toContain("TICKETS_TOKEN")
  })

  test("a runner that doesn't answer gives unknown states", async () => {
    runnerDown()
    fakeDb.queue("query.mcpServer.findMany", [withShares(tickets)])
    const list = await mcpServerHandler.list({ context })
    expect(list.runnerReachable).toBe(false)
    expect(list.servers[0]?.state.status).toBe("unknown")
  })
})

describe("mcpServer.share", () => {
  test("replaces the shares with the caller's organizations", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    fakeDb.queue("query.member.findMany", [
      {
        ...memberRow({ userId: ADMIN_ID, organizationId: equipo.id }),
        organization: equipo,
      },
    ])
    fakeDb.queue("select", [])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("insert", undefined)

    const shared = await mcpServerHandler.share({
      context,
      input: { id: tickets.id, organizationIds: [equipo.id] },
    })

    expect(shared.organizations.map((each) => each.slug)).toEqual([
      "equipo-docs",
    ])
    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert")
    expect(stepArgs(insert, "values")[0]).toEqual([
      { serverId: tickets.id, organizationId: equipo.id },
    ])
  })

  test("refuses an organization the caller isn't in", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    fakeDb.queue("query.member.findMany", [])
    await expectErrorCode(
      mcpServerHandler.share({
        context,
        input: { id: tickets.id, organizationIds: ["org-other"] },
      }),
      "NOT_FOUND"
    )
    noWrites()
  })

  test("refuses a name already shared with the organization", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    fakeDb.queue("query.member.findMany", [
      {
        ...memberRow({ userId: ADMIN_ID, organizationId: equipo.id }),
        organization: equipo,
      },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])
    await expectErrorCode(
      mcpServerHandler.share({
        context,
        input: { id: tickets.id, organizationIds: [equipo.id] },
      }),
      "CONFLICT"
    )
    noWrites()
  })

  test("another admin's server is NOT_FOUND", async () => {
    fakeDb.queue("query.mcpServer.findFirst", undefined)
    await expectErrorCode(
      mcpServerHandler.share({
        context,
        input: { id: tickets.id, organizationIds: [] },
      }),
      "NOT_FOUND"
    )
    noWrites()
  })
})

describe("mcpServer.restart", () => {
  test("asks the runner to stop the server", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    expect(
      await mcpServerHandler.restart({ context, input: { id: tickets.id } })
    ).toEqual({
      id: tickets.id,
      success: true,
    })
    expect(runnerPaths()).toEqual([`/servers/${tickets.id}/stop`])
  })

  test("a runner that doesn't answer is SERVICE_UNAVAILABLE", async () => {
    runnerDown()
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    await expectErrorCode(
      mcpServerHandler.restart({ context, input: { id: tickets.id } }),
      "SERVICE_UNAVAILABLE"
    )
  })
})

describe("mcpServer.tools", () => {
  const listTickets = {
    name: "list_tickets",
    title: "List tickets",
    description: "Lists the open tickets",
    inputSchema: {
      type: "object",
      properties: { project: { type: "string" } },
      required: ["project"],
    },
    annotations: { readOnlyHint: true, openWorldHint: "yes" },
  }

  test("returns the tools the runner lists, with their hints", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    runnerAnswers({ tools: [listTickets, { name: "ping", inputSchema: {} }] })
    expect(
      await mcpServerHandler.tools({ context, input: { id: tickets.id } })
    ).toEqual({
      tools: [
        {
          name: "list_tickets",
          title: "List tickets",
          description: "Lists the open tickets",
          inputSchema: listTickets.inputSchema,
          hints: {
            readOnly: true,
            destructive: null,
            idempotent: null,
            openWorld: null,
          },
        },
        {
          name: "ping",
          title: null,
          description: null,
          inputSchema: {},
          hints: {
            readOnly: null,
            destructive: null,
            idempotent: null,
            openWorld: null,
          },
        },
      ],
    })
    expect(runnerPaths()).toEqual([`/servers/${tickets.id}/tools`])
    noWrites()
  })

  test("sends the runner the owner's configuration", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    runnerAnswers({ tools: [] })
    await mcpServerHandler.tools({ context, input: { id: tickets.id } })
    const [, init] = fetchSpy.mock.calls[0] ?? []
    const body = JSON.parse(String(init?.body))
    expect(body.config).toMatchObject({
      name: tickets.name,
      command: tickets.command,
      args: tickets.args,
      env: tickets.env,
    })
  })

  test("another admin's server is NOT_FOUND and the runner isn't asked", async () => {
    fakeDb.queue("query.mcpServer.findFirst", undefined)
    await expectErrorCode(
      mcpServerHandler.tools({ context, input: { id: tickets.id } }),
      "NOT_FOUND"
    )
    expect(runnerPaths()).toEqual([])
  })

  test("a server that fails to start is BAD_GATEWAY", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    fetchSpy.mockResolvedValue(
      Response.json(
        {
          error: {
            code: "START_FAILED",
            message: "the process exited with code 1",
            stderr: ["boom"],
          },
        },
        { status: 502 }
      )
    )
    await expectErrorCode(
      mcpServerHandler.tools({ context, input: { id: tickets.id } }),
      "BAD_GATEWAY"
    )
  })

  test("a server that doesn't answer in time is GATEWAY_TIMEOUT", async () => {
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    fetchSpy.mockResolvedValue(
      Response.json(
        { error: { code: "TIMEOUT", message: "no answer", stderr: [] } },
        { status: 504 }
      )
    )
    await expectErrorCode(
      mcpServerHandler.tools({ context, input: { id: tickets.id } }),
      "GATEWAY_TIMEOUT"
    )
  })

  test("a runner that doesn't answer is SERVICE_UNAVAILABLE", async () => {
    runnerDown()
    fakeDb.queue("query.mcpServer.findFirst", withShares(tickets))
    await expectErrorCode(
      mcpServerHandler.tools({ context, input: { id: tickets.id } }),
      "SERVICE_UNAVAILABLE"
    )
  })
})

describe("mcpServer.available", () => {
  const shared = mcpServerRow({
    id: "00000000-0000-4000-8000-0000000000c1",
    userId: "other-admin",
  })

  test("an admin gets their own servers, then the shared ones by address", async () => {
    fakeDb.queue("query.mcpServer.findMany", [git])
    fakeDb.queue("select", [
      {
        server: shared,
        organization: {
          id: equipo.id,
          name: "Equipo docs",
          slug: "equipo-docs",
        },
        ownerName: "Ana",
      },
    ])
    runnerAnswers({ states: [] })

    const { servers } = await mcpServerHandler.available({ context })

    expect(servers).toEqual([
      {
        id: git.id,
        address: "git",
        name: "git",
        ownerName: "admin name",
        organization: null,
        status: "unknown",
      },
      {
        id: shared.id,
        address: "equipo-docs/tickets",
        name: "tickets",
        ownerName: "Ana",
        organization: {
          id: equipo.id,
          name: "Equipo docs",
          slug: "equipo-docs",
        },
        status: "unknown",
      },
    ])
  })

  test("a non-admin gets only the shared ones, through a query that requires an admin owner", async () => {
    fakeDb.queue("select", [])
    runnerAnswers({ states: [] })
    const { servers } = await mcpServerHandler.available({
      context: apiKeyContext(),
    })
    expect(servers).toEqual([])
    expect(fakeDb.calls().map((each) => each.op)).toEqual(["select"])
    const [select] = fakeDb.calls("select")
    if (!select) throw new Error("no select")
    expect(
      select.steps.filter((step) => step.method === "innerJoin")
    ).toHaveLength(5)
  })
})
