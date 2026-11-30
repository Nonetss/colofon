import { db } from "@nonete/db"
import { type McpServer, mcpServer } from "@nonete/db/schema"
import { and, eq, inArray } from "drizzle-orm"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import { type RunnerClient, revisionOf } from "#v1/mcp-server/runner/client"
import {
  type ConfigReading,
  type ConfiguredServer,
  readConfig,
} from "#v1/mcp-server/runner/config"

// Reading and replacing an admin's hosted configuration, for the profile's
// procedures and the MCP's configuration tools alike: the same validation,
// one transaction for the whole set and a stop for what it removes. What
// changes is pushed to the open pages of everyone who sees those servers.

export type SaveOutcome =
  | {
      ok: true
      servers: ConfiguredServer[]
      added: string[]
      changed: string[]
      removed: string[]
    }
  | { ok: false; problem: string }

/** The live target of one of `userId`'s servers. */
export function serverTarget(userId: string, id: string): LiveTarget {
  return { kind: "mcp_server", id, ownerId: userId }
}

/**
 * Tells the servers' owner, the members of their organizations and `users`
 * (who saw them before the write) that the hosted servers changed.
 */
export function publishServerChange(
  userId: string,
  ids: string[],
  users: string[] = []
): void {
  liveNotifier().publish({
    users: [userId, ...users],
    targets: ids.map((id) => serverTarget(userId, id)),
    topics: ["mcp-servers"],
  })
}

function configuredOf(row: McpServer): ConfiguredServer {
  return { name: row.name, command: row.command, args: row.args, env: row.env }
}

/** `userId`'s configured servers. */
export async function readStoredServers(
  userId: string
): Promise<ConfiguredServer[]> {
  const rows = await db.query.mcpServer.findMany({ where: { userId } })
  return rows.map(configuredOf)
}

/** Asks the runner to stop `ids`, ignoring a runner that doesn't answer. */
async function stopQuietly(
  runner: () => RunnerClient,
  ids: string[]
): Promise<void> {
  await Promise.all(
    ids.map((id) =>
      runner()
        .stop(id)
        .catch(() => undefined)
    )
  )
}

function asWritten(servers: ConfiguredServer[]): ConfigReading {
  return { ok: true, servers }
}

/**
 * Replaces `userId`'s servers with those of the configuration `text`, or
 * says what is wrong with it and writes nothing. `restore` may complete what
 * was read with what is stored, before anything is written.
 */
export async function replaceServers({
  userId,
  text,
  runner,
  restore = asWritten,
}: {
  userId: string
  text: string
  runner: () => RunnerClient
  restore?: (
    servers: ConfiguredServer[],
    stored: ConfiguredServer[]
  ) => ConfigReading
}): Promise<SaveOutcome> {
  const reading = readConfig(text)
  if (!reading.ok) return reading
  const existing = await db.query.mcpServer.findMany({ where: { userId } })
  const restored = restore(reading.servers, existing.map(configuredOf))
  if (!restored.ok) return restored
  const { servers } = restored
  const byName = new Map(existing.map((row) => [row.name, row]))
  const wanted = new Set(servers.map((server) => server.name))
  const removed = existing.filter((row) => !wanted.has(row.name))
  // The removed servers' shares go with them: who saw them is read first.
  const before = await liveNotifier().audience(
    removed.map((row) => serverTarget(userId, row.id))
  )
  const added: string[] = []
  const changed: string[] = []
  const changedIds: string[] = []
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
        added.push(server.name)
        continue
      }
      if (revisionOf(current) === revisionOf(server)) continue
      await tx
        .update(mcpServer)
        .set({ command: server.command, args: server.args, env: server.env })
        .where(and(eq(mcpServer.id, current.id), eq(mcpServer.userId, userId)))
      changed.push(server.name)
      changedIds.push(current.id)
    }
  })
  await stopQuietly(
    runner,
    removed.map((row) => row.id)
  )
  // A new server isn't shared yet: its owner, always told, is its audience.
  if (added.length > 0 || changed.length > 0 || removed.length > 0) {
    publishServerChange(userId, changedIds, before)
  }
  return {
    ok: true,
    servers,
    added,
    changed,
    removed: removed.map((row) => row.name),
  }
}
