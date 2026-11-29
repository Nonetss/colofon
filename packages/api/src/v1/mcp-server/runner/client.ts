import { createHash } from "node:crypto"
import {
  type CallToolResult,
  isCallToolResult,
} from "@modelcontextprotocol/server"
import { env } from "@nonete/env/server"
import { z } from "zod"

// The backend's side of the MCP runner (apps/mcp-runner): the client of its
// internal API, which sends each request the server's configuration and the
// shared token, and maps every way it can fail to a `RunnerFailure`.

/** A hosted server as the runner needs it. */
export type RunnerServer = {
  id: string
  /** How errors and logs name it: its address for the caller. */
  name: string
  command: string
  args: string[]
  env: Record<string, string>
}

export const SERVER_STATUSES = [
  "stopped",
  "starting",
  "running",
  "failed",
] as const

const runnerTool = z.looseObject({
  name: z.string(),
  title: z.string().optional(),
  description: z.string().optional(),
  inputSchema: z.record(z.string(), z.unknown()),
  outputSchema: z.record(z.string(), z.unknown()).optional(),
  annotations: z.record(z.string(), z.unknown()).optional(),
})

/** A tool as the hosted server declares it. */
export type RunnerTool = z.infer<typeof runnerTool>

const runnerState = z.object({
  id: z.string(),
  status: z.enum(SERVER_STATUSES),
  startedAt: z.string().nullable(),
  toolCount: z.number().nullable(),
  failure: z.string().nullable(),
  stderr: z.array(z.string()),
})

/** What the runner knows about a server. */
export type RunnerState = z.infer<typeof runnerState>

const toolsResponse = z.object({ tools: z.array(runnerTool) })
const callResponse = z.object({ result: z.unknown() })
const statesResponse = z.object({ states: z.array(runnerState) })
const errorResponse = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    stderr: z.array(z.string()).default([]),
  }),
})

export type RunnerFailureCode =
  | "UNREACHABLE"
  | "INVALID_RESPONSE"
  | "START_FAILED"
  | "TIMEOUT"
  | "UNKNOWN_TOOL"
  | "CALL_FAILED"

const RUNNER_CODES = [
  "START_FAILED",
  "TIMEOUT",
  "UNKNOWN_TOOL",
  "CALL_FAILED",
] as const

function isRunnerCode(code: string): code is (typeof RUNNER_CODES)[number] {
  return RUNNER_CODES.some((known) => known === code)
}

/** Why a request to the runner failed, in English, never with a value. */
export class RunnerFailure extends Error {
  readonly code: RunnerFailureCode
  readonly stderr: string[]

  constructor(code: RunnerFailureCode, message: string, stderr: string[] = []) {
    super(message)
    this.code = code
    this.stderr = stderr
  }
}

// A few seconds above the runner's own timeouts, so the runner's answer
// arrives first: a start (120 s) plus a call (120 s), and the quick routes.
const CALL_TIMEOUT_MS = 245_000
const TOOLS_TIMEOUT_MS = 155_000
const QUICK_TIMEOUT_MS = 10_000

/** Whether the hosted servers are on: the backend knows the runner. */
export function hostedMcpEnabled(): boolean {
  return env.MCP_RUNNER_URL !== undefined && env.MCP_RUNNER_TOKEN !== undefined
}

/**
 * Changes whenever the command, the arguments or the environment do, so the
 * runner restarts the process; the order of the env keys doesn't count.
 */
export function revisionOf(
  server: Pick<RunnerServer, "command" | "args" | "env">
) {
  const env = Object.entries(server.env).toSorted(([a], [b]) =>
    a.localeCompare(b)
  )
  return createHash("sha256")
    .update(JSON.stringify([server.command, server.args, env]))
    .digest("hex")
}

function configOf(server: RunnerServer) {
  return {
    name: server.name,
    revision: revisionOf(server),
    command: server.command,
    args: server.args,
    env: server.env,
  }
}

type Fetch = (input: string, init: RequestInit) => Promise<Response>

export type RunnerClient = {
  tools: (server: RunnerServer) => Promise<RunnerTool[]>
  call: (
    server: RunnerServer,
    tool: string,
    args: Record<string, unknown>
  ) => Promise<CallToolResult>
  stop: (id: string) => Promise<void>
  states: (ids: string[]) => Promise<RunnerState[]>
}

export function createRunnerClient({
  url,
  token,
  fetch,
}: {
  url: string
  token: string
  fetch: Fetch
}): RunnerClient {
  const base = url.replace(/\/+$/, "")

  async function post(path: string, body: unknown, timeoutMs: number) {
    let response: Response
    try {
      response = await fetch(`${base}${path}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      throw new RunnerFailure("UNREACHABLE", "The MCP runner is not responding")
    }
    const json: unknown = await response.json().catch(() => null)
    if (response.ok) return json
    const failure = errorResponse.safeParse(json)
    if (failure.success && isRunnerCode(failure.data.error.code)) {
      throw new RunnerFailure(
        failure.data.error.code,
        failure.data.error.message,
        failure.data.error.stderr
      )
    }
    throw new RunnerFailure(
      "INVALID_RESPONSE",
      `The MCP runner answered status ${response.status}`
    )
  }

  function parsed<T>(schema: z.ZodType<T>, json: unknown): T {
    const result = schema.safeParse(json)
    if (result.success) return result.data
    throw new RunnerFailure(
      "INVALID_RESPONSE",
      "The MCP runner sent an unexpected answer"
    )
  }

  return {
    async tools(server) {
      const json = await post(
        `/servers/${server.id}/tools`,
        { config: configOf(server) },
        TOOLS_TIMEOUT_MS
      )
      return parsed(toolsResponse, json).tools
    },

    async call(server, tool, args) {
      const json = await post(
        `/servers/${server.id}/call`,
        { config: configOf(server), tool, arguments: args },
        CALL_TIMEOUT_MS
      )
      const { result } = parsed(callResponse, json)
      if (isCallToolResult(result)) return result
      throw new RunnerFailure(
        "INVALID_RESPONSE",
        `The server "${server.name}" sent a result that is not a tool result`
      )
    },

    async stop(id) {
      await post(`/servers/${id}/stop`, {}, QUICK_TIMEOUT_MS)
    },

    async states(ids) {
      if (ids.length === 0) return []
      const json = await post("/states", { ids }, QUICK_TIMEOUT_MS)
      return parsed(statesResponse, json).states
    },
  }
}

/** The client of the configured runner; only call it when it is enabled. */
export function runner(): RunnerClient {
  const url = env.MCP_RUNNER_URL
  const token = env.MCP_RUNNER_TOKEN
  if (url === undefined || token === undefined) {
    throw new Error("The MCP runner is not configured")
  }
  return createRunnerClient({ url, token, fetch: globalThis.fetch })
}
