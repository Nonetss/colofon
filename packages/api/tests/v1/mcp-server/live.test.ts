import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mcpServerRow, memberRow, organizationRow } from "@nonete/db/testing"
import { adminContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import { mcpServerHandler } from "#v1/mcp-server/handler"
import type { RunnerClient } from "#v1/mcp-server/runner/client"
import { replaceServers } from "#v1/mcp-server/store/servers"

// What the hosted servers' writes push to the open pages of everyone who
// sees them, from the profile and the MCP's `mcp_save_config` alike.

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

function targetOf(id: string): LiveTarget {
  return { kind: "mcp_server", id, ownerId: ADMIN_ID }
}

const runner: RunnerClient = {
  tools: async () => [],
  call: async () => ({ content: [] }),
  stop: async () => {},
  states: async () => [],
}

function shared(row: typeof tickets) {
  return { ...row, shares: [{ organization: equipo }] }
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  resetLive()
  testEnv.MCP_RUNNER_URL = "http://runner:3100"
  testEnv.MCP_RUNNER_TOKEN = "t".repeat(32)
  fetchSpy.mockReset()
  fetchSpy.mockResolvedValue(Response.json({ stopped: true }))
})

describe("replaceServers: live changes", () => {
  test("publishes mcp-servers to the owner, who saw the removed ones and who sees the changed ones", async () => {
    setLiveAudience(["luis"])
    fakeDb.queue("query.mcpServer.findMany", [tickets, git])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("update", undefined)
    fakeDb.queue("insert", undefined)

    await replaceServers({
      userId: ADMIN_ID,
      text: JSON.stringify({
        mcpServers: {
          git: { command: "npx", args: ["-y", "git-mcp@2"] },
          fs: { command: "npx", args: ["fs-mcp"] },
        },
      }),
      runner: () => runner,
    })

    expect(liveCalls.audience).toEqual([[targetOf(tickets.id)]])
    expect(liveCalls.published).toEqual([
      {
        users: [ADMIN_ID, "luis"],
        targets: [targetOf(git.id)],
        topics: ["mcp-servers"],
      },
    ])
  })

  test("a configuration that changes nothing publishes nothing", async () => {
    fakeDb.queue("query.mcpServer.findMany", [tickets])

    await replaceServers({
      userId: ADMIN_ID,
      text: JSON.stringify({
        mcpServers: {
          tickets: {
            command: tickets.command,
            args: tickets.args,
            env: tickets.env,
          },
        },
      }),
      runner: () => runner,
    })

    expect(liveCalls.published).toEqual([])
  })

  test("an invalid configuration publishes nothing", async () => {
    const saved = await replaceServers({
      userId: ADMIN_ID,
      text: "{",
      runner: () => runner,
    })

    expect(saved.ok).toBe(false)
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("mcpServer.saveConfig: live changes", () => {
  test("a new server publishes mcp-servers to its owner", async () => {
    fakeDb.queue("query.mcpServer.findMany", [])
    fakeDb.queue("insert", undefined)

    await mcpServerHandler.saveConfig({
      context,
      input: {
        config: JSON.stringify({
          mcpServers: { fs: { command: "npx", args: ["fs-mcp"] } },
        }),
      },
    })

    expect(liveCalls.published).toEqual([
      { users: [ADMIN_ID], targets: [], topics: ["mcp-servers"] },
    ])
  })
})

describe("mcpServer.share: live changes", () => {
  test("publishes mcp-servers to whoever saw it before and sees it after", async () => {
    setLiveAudience(["luis"])
    fakeDb.queue("query.mcpServer.findFirst", shared(tickets))
    fakeDb.queue("delete", undefined)

    await mcpServerHandler.share({
      context,
      input: { id: tickets.id, organizationIds: [] },
    })

    expect(liveCalls.audience).toEqual([[targetOf(tickets.id)]])
    expect(liveCalls.published).toEqual([
      {
        users: [ADMIN_ID, "luis"],
        targets: [targetOf(tickets.id)],
        topics: ["mcp-servers"],
      },
    ])
  })

  test("a refused share reads no audience and publishes nothing", async () => {
    fakeDb.queue("query.mcpServer.findFirst", shared(tickets))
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
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("mcpServer.restart: live changes", () => {
  test("publishes mcp-servers to whoever sees the server", async () => {
    fakeDb.queue("query.mcpServer.findFirst", shared(tickets))

    await mcpServerHandler.restart({ context, input: { id: tickets.id } })

    expect(liveCalls.published).toEqual([
      {
        users: [ADMIN_ID],
        targets: [targetOf(tickets.id)],
        topics: ["mcp-servers"],
      },
    ])
  })

  test("a runner that doesn't answer publishes nothing", async () => {
    fetchSpy.mockRejectedValue(new TypeError("connection refused"))
    fakeDb.queue("query.mcpServer.findFirst", shared(tickets))

    await expectErrorCode(
      mcpServerHandler.restart({ context, input: { id: tickets.id } }),
      "SERVICE_UNAVAILABLE"
    )
    expect(liveCalls.published).toEqual([])
  })
})
