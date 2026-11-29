import { beforeEach, describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  createRunnerClient,
  hostedMcpEnabled,
  RunnerFailure,
  type RunnerServer,
  revisionOf,
} from "#v1/mcp-server/runner/client"

beforeEach(resetEnv)

const server: RunnerServer = {
  id: "00000000-0000-4000-8000-0000000000b1",
  name: "equipo-docs/tickets",
  command: "uvx",
  args: ["tickets-mcp"],
  env: { TICKETS_TOKEN: "abc", TICKETS_URL: "https://tickets.example" },
}

type Sent = { url: string; init: RequestInit }

function fakeFetch(respond: (sent: Sent) => Response | Promise<Response>) {
  const sent: Sent[] = []
  const fetch = async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return await respond({ url, init })
  }
  return { sent, fetch }
}

function client(respond: (sent: Sent) => Response | Promise<Response>) {
  const fake = fakeFetch(respond)
  return {
    sent: fake.sent,
    runner: createRunnerClient({
      url: "http://runner:3100/",
      token: "the-token",
      fetch: fake.fetch,
    }),
  }
}

function bodyOf(sent: Sent | undefined): unknown {
  if (sent === undefined || typeof sent.init.body !== "string") return null
  return JSON.parse(sent.init.body)
}

async function failure(promise: Promise<unknown>): Promise<RunnerFailure> {
  try {
    await promise
  } catch (error) {
    if (error instanceof RunnerFailure) return error
    throw error
  }
  throw new Error("Expected a RunnerFailure")
}

describe("hostedMcpEnabled", () => {
  test("is off unless both the URL and the token are set", () => {
    expect(hostedMcpEnabled()).toBe(false)
    testEnv.MCP_RUNNER_URL = "http://runner:3100"
    expect(hostedMcpEnabled()).toBe(false)
    testEnv.MCP_RUNNER_TOKEN = "a".repeat(32)
    expect(hostedMcpEnabled()).toBe(true)
  })
})

describe("revisionOf", () => {
  test("ignores the order of the env keys and changes with any value", () => {
    const reordered = {
      ...server,
      env: { TICKETS_URL: "https://tickets.example", TICKETS_TOKEN: "abc" },
    }
    expect(revisionOf(reordered)).toBe(revisionOf(server))
    expect(
      revisionOf({ ...server, env: { ...server.env, TICKETS_TOKEN: "xyz" } })
    ).not.toBe(revisionOf(server))
    expect(revisionOf({ ...server, args: ["other"] })).not.toBe(
      revisionOf(server)
    )
  })
})

describe("createRunnerClient", () => {
  test("sends the token and the configuration with its revision", async () => {
    const { runner, sent } = client(() =>
      Response.json({
        tools: [{ name: "list_tickets", inputSchema: { type: "object" } }],
      })
    )
    const tools = await runner.tools(server)
    expect(tools.map((tool) => tool.name)).toEqual(["list_tickets"])
    expect(sent[0]?.url).toBe(`http://runner:3100/servers/${server.id}/tools`)
    expect(new Headers(sent[0]?.init.headers).get("authorization")).toBe(
      "Bearer the-token"
    )
    expect(bodyOf(sent[0])).toEqual({
      config: {
        name: "equipo-docs/tickets",
        revision: revisionOf(server),
        command: "uvx",
        args: ["tickets-mcp"],
        env: server.env,
      },
    })
  })

  test("returns a call's result unchanged", async () => {
    const result: CallToolResult = {
      content: [{ type: "text", text: "jobs" }],
      isError: true,
    }
    const { runner, sent } = client(() => Response.json({ result }))
    expect(await runner.call(server, "list_tickets", { page: 1 })).toEqual(
      result
    )
    expect(bodyOf(sent[0])).toMatchObject({
      tool: "list_tickets",
      arguments: { page: 1 },
    })
  })

  test("maps the runner's errors with their stderr", async () => {
    const { runner } = client(() =>
      Response.json(
        {
          error: {
            code: "START_FAILED",
            message: "it failed",
            stderr: ["boom"],
          },
        },
        { status: 502 }
      )
    )
    const error = await failure(runner.tools(server))
    expect(error.code).toBe("START_FAILED")
    expect(error.message).toBe("it failed")
    expect(error.stderr).toEqual(["boom"])
  })

  test("a runner that can't be reached is UNREACHABLE", async () => {
    const { runner } = client(() => {
      throw new TypeError("connection refused")
    })
    expect((await failure(runner.states([server.id]))).code).toBe("UNREACHABLE")
  })

  test("an unexpected answer is INVALID_RESPONSE", async () => {
    const { runner } = client(() => Response.json({ result: { nope: true } }))
    expect((await failure(runner.call(server, "x", {}))).code).toBe(
      "INVALID_RESPONSE"
    )
    const unauthorized = client(() =>
      Response.json(
        { error: { code: "UNAUTHORIZED", message: "no" } },
        { status: 401 }
      )
    )
    expect((await failure(unauthorized.runner.stop(server.id))).code).toBe(
      "INVALID_RESPONSE"
    )
  })

  test("states of no ids sends nothing", async () => {
    const { runner, sent } = client(() => Response.json({ states: [] }))
    expect(await runner.states([])).toEqual([])
    expect(sent).toHaveLength(0)
  })
})
