import { db } from "@nonete/db"
import { type McpServer, mcpServer, mcpServerShare } from "@nonete/db/schema"
import { and, eq, inArray } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { toIso } from "#shared/dates"
import { assertFound } from "#shared/not-found"
import {
  organizationsOf,
  ownersOrganizations,
} from "#shared/organization-shares"
import {
  assertSharedNameFree,
  type Caller,
  usableServers,
} from "#v1/mcp-server/access"
import {
  type ConfiguredServer,
  readConfig,
  writeConfig,
} from "#v1/mcp-server/config"
import type { mcpServerInput } from "#v1/mcp-server/input"
import type { mcpServerOutput } from "#v1/mcp-server/output"
import {
  hostedMcpEnabled,
  RunnerFailure,
  type RunnerState,
  type RunnerTool,
  revisionOf,
  runner,
} from "#v1/mcp-server/runner"

// The admin's hosted MCP servers: the configuration they edit as JSON, the
// state the runner reports, their shares, and the servers any caller can use
// (`access.ts`). Every write filters by owner, so another user's server reads
// as not found. The agent's tool calls go through `HostedMcpAccess`
// (`v1/mcp/tools/hosted.ts`), not through a procedure.

type StateOutput = z.infer<
  typeof mcpServerOutput.list
>["servers"][number]["state"]

type ToolOutput = z.infer<typeof mcpServerOutput.tools>["tools"][number]

const NOT_FOUND = "Servidor MCP no encontrado"
const RUNNER_DOWN = "El ejecutor de MCP no responde"

/** Throws unless the MCP runner is configured on this server. */
function assertEnabled(): void {
  if (hostedMcpEnabled()) return
  throw errors.SERVICE_UNAVAILABLE({
    message: "El ejecutor de MCP no está configurado en este servidor",
  })
}

/** The signed-in caller; `UNAUTHORIZED` without one. */
export function callerOf(context: Context): Caller {
  if (context.user === null) throw errors.UNAUTHORIZED()
  return {
    id: context.user.id,
    name: context.user.name,
    role: context.user.role,
  }
}

function configuredOf(row: McpServer): ConfiguredServer {
  return { name: row.name, command: row.command, args: row.args, env: row.env }
}

function unknownState(): StateOutput {
  return {
    status: "unknown",
    startedAt: null,
    toolCount: null,
    failure: null,
    stderr: [],
  }
}

function toStateOutput(state: RunnerState | undefined): StateOutput {
  if (state === undefined) return unknownState()
  return {
    status: state.status,
    startedAt: state.startedAt,
    toolCount: state.toolCount,
    failure: state.failure,
    stderr: state.stderr,
  }
}

/** The runner's state of each of `ids`, or null when it doesn't answer. */
async function statesOf(
  ids: string[]
): Promise<Map<string, RunnerState> | null> {
  try {
    const states = await runner().states(ids)
    return new Map(states.map((state) => [state.id, state]))
  } catch (error) {
    if (error instanceof RunnerFailure) return null
    throw error
  }
}

/** Asks the runner to stop `ids`, ignoring a runner that doesn't answer. */
async function stopQuietly(ids: string[]): Promise<void> {
  await Promise.all(
    ids.map((id) =>
      runner()
        .stop(id)
        .catch(() => undefined)
    )
  )
}

/** One of `userId`'s servers, with the organizations it is shared with. */
async function findOwned(userId: string, id: string) {
  const row = await db.query.mcpServer.findFirst({
    where: { id, userId },
    with: { shares: { with: { organization: true } } },
  })
  return assertFound(row, NOT_FOUND)
}

/** One annotation hint, when the server declares it as a boolean. */
function hintOf(tool: RunnerTool, key: string): boolean | null {
  const value = tool.annotations?.[key]
  if (typeof value === "boolean") return value
  return null
}

function textOrNull(value: string | undefined): string | null {
  if (value === undefined || value.trim() === "") return null
  return value
}

function toToolOutput(tool: RunnerTool): ToolOutput {
  return {
    name: tool.name,
    title: textOrNull(tool.title),
    description: textOrNull(tool.description),
    inputSchema: tool.inputSchema,
    hints: {
      readOnly: hintOf(tool, "readOnlyHint"),
      destructive: hintOf(tool, "destructiveHint"),
      idempotent: hintOf(tool, "idempotentHint"),
      openWorld: hintOf(tool, "openWorldHint"),
    },
  }
}

/** Why listing a server's tools failed, for the admin. */
function toolsError(failure: RunnerFailure) {
  if (failure.code === "UNREACHABLE") {
    return errors.SERVICE_UNAVAILABLE({ message: RUNNER_DOWN })
  }
  if (failure.code === "TIMEOUT") {
    return errors.GATEWAY_TIMEOUT({
      message: "El servidor no respondió a tiempo: revisa su salida",
    })
  }
  return errors.BAD_GATEWAY({
    message: "El servidor no arrancó o respondió mal: revisa su salida",
  })
}

function changed(row: McpServer, server: ConfiguredServer): boolean {
  return revisionOf(row) !== revisionOf(server)
}

export const mcpServerHandler = {
  status() {
    return { enabled: hostedMcpEnabled() }
  },

  async config({ context }: { context: Context }) {
    assertEnabled()
    const { id } = callerOf(context)
    const rows = await db.query.mcpServer.findMany({ where: { userId: id } })
    return { config: writeConfig(rows.map(configuredOf)) }
  },

  async saveConfig({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof mcpServerInput.saveConfig>
  }) {
    assertEnabled()
    const userId = callerOf(context).id
    const reading = readConfig(input.config)
    if (!reading.ok) throw errors.BAD_REQUEST({ message: reading.problem })
    const { servers } = reading
    const existing = await db.query.mcpServer.findMany({ where: { userId } })
    const byName = new Map(existing.map((row) => [row.name, row]))
    const wanted = new Set(servers.map((server) => server.name))
    const removed = existing.filter((row) => !wanted.has(row.name))
    await db.transaction(async (tx) => {
      if (removed.length > 0) {
        await tx.delete(mcpServer).where(
          and(
            eq(mcpServer.userId, userId),
            inArray(
              mcpServer.id,
              removed.map((row) => row.id)
            )
          )
        )
      }
      for (const server of servers) {
        const current = byName.get(server.name)
        if (current === undefined) {
          await tx.insert(mcpServer).values({ userId, ...server })
          continue
        }
        if (!changed(current, server)) continue
        await tx
          .update(mcpServer)
          .set({ command: server.command, args: server.args, env: server.env })
          .where(
            and(eq(mcpServer.id, current.id), eq(mcpServer.userId, userId))
          )
      }
    })
    await stopQuietly(removed.map((row) => row.id))
    return { config: writeConfig(servers) }
  },

  async list({ context }: { context: Context }) {
    assertEnabled()
    const { id: userId } = callerOf(context)
    const rows = await db.query.mcpServer.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      with: { shares: { with: { organization: true } } },
    })
    const states = await statesOf(rows.map((row) => row.id))
    return {
      runnerReachable: states !== null,
      servers: rows.map((row) => ({
        id: row.id,
        name: row.name,
        command: row.command,
        organizations: organizationsOf(row.shares),
        state: toStateOutput(states?.get(row.id)),
        updatedAt: toIso(row.updatedAt),
      })),
    }
  },

  async share({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof mcpServerInput.share>
  }) {
    assertEnabled()
    const userId = callerOf(context).id
    const current = await findOwned(userId, input.id)
    const wanted = [...new Set(input.organizationIds)]
    const memberships = await ownersOrganizations(userId, wanted)
    if (memberships.length !== wanted.length)
      throw errors.NOT_FOUND({ message: "Organización no encontrada" })
    await assertSharedNameFree(current.name, wanted, current.id)
    await db.transaction(async (tx) => {
      await tx
        .delete(mcpServerShare)
        .where(eq(mcpServerShare.serverId, current.id))
      if (wanted.length === 0) return
      await tx.insert(mcpServerShare).values(
        wanted.map((organizationId) => ({
          serverId: current.id,
          organizationId,
        }))
      )
    })
    return { id: current.id, organizations: organizationsOf(memberships) }
  },

  async restart({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof mcpServerInput.restart>
  }) {
    assertEnabled()
    const current = await findOwned(callerOf(context).id, input.id)
    try {
      await runner().stop(current.id)
    } catch (error) {
      if (error instanceof RunnerFailure) {
        throw errors.SERVICE_UNAVAILABLE({ message: RUNNER_DOWN })
      }
      throw error
    }
    return { id: current.id, success: true }
  },

  async tools({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof mcpServerInput.tools>
  }) {
    assertEnabled()
    const current = await findOwned(callerOf(context).id, input.id)
    try {
      const tools = await runner().tools({
        id: current.id,
        name: current.name,
        command: current.command,
        args: current.args,
        env: current.env,
      })
      return { tools: tools.map(toToolOutput) }
    } catch (error) {
      if (error instanceof RunnerFailure) throw toolsError(error)
      throw error
    }
  },

  async available({ context }: { context: Context }) {
    assertEnabled()
    const servers = await usableServers(callerOf(context))
    const states = await statesOf(servers.map((usable) => usable.server.id))
    return {
      servers: servers.map((usable) => ({
        id: usable.server.id,
        address: usable.address,
        name: usable.server.name,
        ownerName: usable.ownerName,
        organization: usable.organization,
        status: toStateOutput(states?.get(usable.server.id)).status,
      })),
    }
  },
}
