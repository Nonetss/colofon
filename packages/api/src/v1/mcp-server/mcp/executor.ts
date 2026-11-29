import type { CallToolResult } from "@modelcontextprotocol/server"
import type { Logger } from "pino"
import { maskedServers, restoreMasked } from "#v1/mcp-server/mcp/masking"
import {
  type RunnerClient,
  RunnerFailure,
  type RunnerServer,
  type RunnerTool,
} from "#v1/mcp-server/runner/client"
import { writeConfig } from "#v1/mcp-server/runner/config"
import {
  type Caller,
  findUsable,
  type UsableServer,
} from "#v1/mcp-server/store/access"
import { readStoredServers, replaceServers } from "#v1/mcp-server/store/servers"

// The MCP's pipeline for the hosted servers, bound to the caller. For
// `mcp_tools` and `mcp_call`: find the server by the address the caller knows
// it by, send its owner's configuration to the runner, and turn every failure
// into a message for the agent. For `mcp_config` and `mcp_save_config`: an
// admin reads and replaces their own configuration. It has no procedure on
// purpose, like `request`: a REST twin would expose every hosted server's
// tools, and the installing of servers, to every API key and `/scalar`. The
// profile does both through `v1.mcpServer`, which takes a browser session
// only.

/** Who is calling: the user and the API key the request came with. */
export type HostedCaller = Caller & { apiKeyId: string | null }

export type ToolsOutcome =
  | { ok: true; address: string; tools: RunnerTool[] }
  | { ok: false; message: string }

export type CallOutcome =
  | { ok: true; result: CallToolResult }
  | { ok: false; message: string }

export type CallInput = {
  server: string
  tool: string
  arguments: Record<string, unknown>
}

export type ConfigOutcome =
  | { ok: true; config: string }
  | { ok: false; message: string }

export type SaveConfigOutcome =
  | { ok: true; added: string[]; changed: string[]; removed: string[] }
  | { ok: false; message: string }

const ADMINS_ONLY =
  "Only an admin can read or change the hosted MCP servers' configuration."

/** How many stderr lines an error shows the agent. */
const STDERR_SHOWN = 20

function notFound(address: string): string {
  return `The hosted MCP server "${address}" doesn't exist or isn't shared with you. Call mcp_servers to list the ones you can use.`
}

function runnerServerOf(usable: UsableServer): RunnerServer {
  return {
    id: usable.server.id,
    name: usable.address,
    command: usable.server.command,
    args: usable.server.args,
    env: usable.server.env,
  }
}

/** The failure as the agent reads it, with the last stderr lines. */
export function failureMessage(failure: RunnerFailure): string {
  if (failure.code === "UNREACHABLE") {
    return "The MCP runner is not responding: the hosted servers can't be used right now. Try again later."
  }
  const stderr = failure.stderr.slice(-STDERR_SHOWN)
  if (stderr.length === 0) return failure.message
  return [
    failure.message,
    "",
    "Last lines it wrote to stderr:",
    "```",
    ...stderr,
    "```",
  ].join("\n")
}

export function createHostedExecutor({
  caller,
  runner,
  logger,
}: {
  caller: HostedCaller
  runner: () => RunnerClient
  logger: Logger
}) {
  return {
    /** The caller's configuration as the editor holds it, `env` masked. */
    async config(): Promise<ConfigOutcome> {
      if (caller.role !== "admin") return { ok: false, message: ADMINS_ONLY }
      const servers = await readStoredServers(caller.id)
      return { ok: true, config: writeConfig(maskedServers(servers)) }
    },

    /** Replaces the caller's servers with those of the JSON `text`. */
    async saveConfig(text: string): Promise<SaveConfigOutcome> {
      if (caller.role !== "admin") return { ok: false, message: ADMINS_ONLY }
      const saved = await replaceServers({
        userId: caller.id,
        text,
        runner,
        restore: restoreMasked,
      })
      if (!saved.ok) return { ok: false, message: saved.problem }
      const { added, changed, removed } = saved
      logger.info(
        {
          userId: caller.id,
          apiKeyId: caller.apiKeyId,
          added,
          changed,
          removed,
        },
        "hosted mcp config saved"
      )
      return { ok: true, added, changed, removed }
    },

    async tools(address: string): Promise<ToolsOutcome> {
      const usable = await findUsable(caller, address)
      if (usable === null) return { ok: false, message: notFound(address) }
      try {
        const tools = await runner().tools(runnerServerOf(usable))
        return { ok: true, address: usable.address, tools }
      } catch (error) {
        if (error instanceof RunnerFailure) {
          return { ok: false, message: failureMessage(error) }
        }
        throw error
      }
    },

    async call(input: CallInput): Promise<CallOutcome> {
      const started = Date.now()
      const usable = await findUsable(caller, input.server)
      if (usable === null) return { ok: false, message: notFound(input.server) }
      const record = (outcome: string) =>
        logger.info(
          {
            userId: caller.id,
            apiKeyId: caller.apiKeyId,
            server: usable.address,
            serverId: usable.server.id,
            ownerId: usable.server.userId,
            tool: input.tool,
            outcome,
            durationMs: Date.now() - started,
          },
          "hosted mcp call"
        )
      try {
        const result = await runner().call(
          runnerServerOf(usable),
          input.tool,
          input.arguments
        )
        const outcome = result.isError === true ? "tool-error" : "ok"
        record(outcome)
        return { ok: true, result }
      } catch (error) {
        if (error instanceof RunnerFailure) {
          record(error.code)
          return { ok: false, message: failureMessage(error) }
        }
        record("error")
        throw error
      }
    },
  }
}

export type HostedExecutor = ReturnType<typeof createHostedExecutor>
