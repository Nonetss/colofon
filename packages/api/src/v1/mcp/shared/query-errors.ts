import type { McpServer } from "@modelcontextprotocol/server"
import { child } from "@nonete/logger"
import { DrizzleQueryError } from "drizzle-orm"
import { errorResult } from "#v1/mcp/shared/results"

// A tool that throws is answered by the SDK with the error's message, and a
// failed query's message is its SQL with every parameter: what was being
// saved, back to the agent. Those are answered with a short text instead.

const DATABASE_FAILURE =
  "The platform's database failed, so the call did not finish. Its log has the reason."

const queryLogger = child({ module: "mcp" })

/** The log keeps the query and why it failed, never its parameters. */
function failureOf(tool: unknown, error: unknown) {
  if (!(error instanceof DrizzleQueryError)) throw error
  queryLogger.error(
    { tool, query: error.query, reason: error.cause?.message },
    "MCP tool query failed"
  )
  return errorResult(DATABASE_FAILURE)
}

/**
 * Wraps the callback of every tool registered on `server` from now on, in
 * one place so no tool can be left out. Through `Reflect`, which keeps
 * `registerTool`'s declared types for the registrations.
 */
export function hideQueryErrors(server: McpServer): void {
  const register: unknown = Reflect.get(server, "registerTool")
  if (typeof register !== "function") {
    throw new Error("The MCP server has no registerTool")
  }
  Reflect.set(
    server,
    "registerTool",
    (name: unknown, config: unknown, callback: unknown) => {
      if (typeof callback !== "function") {
        throw new Error("An MCP tool needs a callback")
      }
      const guarded = async (...args: unknown[]) => {
        try {
          return await Reflect.apply(callback, undefined, args)
        } catch (error) {
          return failureOf(name, error)
        }
      }
      return Reflect.apply(register, server, [name, config, guarded])
    }
  )
}
