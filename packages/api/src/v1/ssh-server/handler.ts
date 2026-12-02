import { db } from "@nonete/db"
import { withKeysetPagination } from "@nonete/db/keyset-pagination"
import { type SshUsage, sshServer, sshUsage, user } from "@nonete/db/schema"
import { asc, eq, lt, or } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import { defaultSshClient, type SshClient } from "#lib/ssh/client"
import { ownRowsOf, viewerOf } from "#shared/api-keys/request"
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  paginate,
} from "#shared/lists/pagination"
import { toIso } from "#shared/procedures/dates"
import { requireUserId } from "#shared/procedures/session"
import { assertSshEnabled } from "#shared/ssh/credential-sharing"
import type { sshServerInput } from "#v1/ssh-server/input"
import type { sshServerOutput } from "#v1/ssh-server/output"
import {
  type AvailableCredential,
  credentialsAvailableTo,
  credentialsOfOwners,
  type SharedServer,
  sharedServerAddress,
  sharedServersOf,
  statusOf,
} from "#v1/ssh-server/store/access"
import {
  assertCredentialAvailable,
  assertServerNameFree,
  deleteServer,
  findOwnedServer,
  groupsByServer,
  insertServer,
  type ServerData,
  scanHostKeyOf,
  toServer,
  updateServer,
} from "#v1/ssh-server/store/servers"

// The caller's own SSH servers, from the browser: every write is the
// caller's (another user's server reads as not found), and the servers of
// groups shared with the caller are only listed. Agents save and delete
// servers through the MCP's tools instead (`store/servers.ts`), and run
// commands on them with `ssh` (`mcp/command.ts`).

type SharedServerOutput = z.infer<typeof sshServerOutput.sharedServer>
type UsageEntry = z.infer<typeof sshServerOutput.usage>["entries"][number]

/** How long the SSH usage log keeps an entry. */
const USAGE_RETENTION_DAYS = 90

const OUTCOMES = ["ran", "timeout", "refused", "failed"] as const
type Outcome = (typeof OUTCOMES)[number]

function isOutcome(value: string): value is Outcome {
  return OUTCOMES.some((outcome) => outcome === value)
}

function toSharedServer(
  shared: SharedServer,
  available: Map<string, AvailableCredential>
): SharedServerOutput {
  const { server } = shared
  const { status, credential } = statusOf(server, available)
  const username = credential === null ? null : credential.credential.username
  return {
    id: server.id,
    name: server.name,
    description: server.description,
    host: server.host,
    port: server.port,
    hostKeyFingerprint: server.hostKeyFingerprint,
    hostKeyAlgorithm: server.hostKeyAlgorithm,
    status,
    username,
    organization: shared.organization,
    group: shared.group,
    ownerName: shared.ownerName,
    address: sharedServerAddress(shared),
  }
}

function ownersCredentials(
  byOwner: Map<string, Map<string, AvailableCredential>>,
  owner: string
): Map<string, AvailableCredential> {
  const credentials = byOwner.get(owner)
  if (credentials !== undefined) return credentials
  return new Map()
}

type UsageRow = {
  usage: SshUsage
  caller: { id: string; name: string } | null
}

function toUsageEntry({ usage: row, caller }: UsageRow): UsageEntry {
  if (!isOutcome(row.outcome)) {
    throw new Error(`Unknown SSH usage outcome: ${row.outcome}`)
  }
  return {
    id: row.id,
    user: caller,
    apiKeyId: row.apiKeyId,
    serverId: row.serverId,
    serverName: row.serverName,
    command: row.command,
    outcome: row.outcome,
    exitCode: row.exitCode,
    signal: row.signal,
    detail: row.detail,
    durationMs: row.durationMs,
    createdAt: toIso(row.createdAt),
  }
}

function nextUsageCursor(
  hasMore: boolean,
  lastRow: UsageRow | undefined
): string | null {
  if (!hasMore || !lastRow) return null
  return encodeKeysetCursor(lastRow.usage.createdAt, lastRow.usage.id)
}

/** Whether an update moves the server to another host or port. */
function moves(
  input: z.infer<typeof sshServerInput.update>,
  current: { host: string; port: number }
): boolean {
  if (input.host !== undefined && input.host !== current.host) return true
  return input.port !== undefined && input.port !== current.port
}

export const sshServerHandler = {
  async list({ context }: { context: Context }) {
    const viewer = viewerOf(context)
    const { userId } = viewer
    if (!secretsEnabled()) return { enabled: false, servers: [], shared: [] }
    const rows = await db
      .select()
      .from(sshServer)
      .where(eq(sshServer.userId, userId))
      .orderBy(asc(sshServer.name))
    const available = await credentialsAvailableTo(userId)
    const groups = await groupsByServer(userId)
    const shared = await sharedServersOf(viewer)
    const byOwner = await credentialsOfOwners(shared)
    return {
      enabled: true,
      servers: ownRowsOf(viewer, rows).map((row) =>
        toServer(row, available, groups)
      ),
      shared: shared.map((each) =>
        toSharedServer(each, ownersCredentials(byOwner, each.server.userId))
      ),
    }
  },

  async create({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshServerInput.create>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    await assertServerNameFree(userId, input.name, null)
    const available = await credentialsAvailableTo(userId)
    assertCredentialAvailable(available, input.credentialId)
    const row = await insertServer(userId, {
      name: input.name,
      description: input.description,
      host: input.host,
      port: input.port,
      hostKeyFingerprint: input.hostKey.fingerprint,
      hostKeyAlgorithm: input.hostKey.algorithm,
      credentialId: input.credentialId,
    })
    return toServer(row, available, new Map())
  },

  async update({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshServerInput.update>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const current = await findOwnedServer(userId, input.id)
    if (moves(input, current) && input.hostKey === undefined) {
      throw errors.BAD_REQUEST({
        message:
          "Al cambiar el host o el puerto hay que volver a leer o escribir la clave del servidor",
      })
    }
    if (input.name !== undefined && input.name !== current.name) {
      await assertServerNameFree(userId, input.name, current.id)
    }
    const available = await credentialsAvailableTo(userId)
    if (input.credentialId !== undefined) {
      assertCredentialAvailable(available, input.credentialId)
    }
    const changes: Partial<ServerData> = {}
    if (input.name !== undefined) changes.name = input.name
    if (input.description !== undefined) changes.description = input.description
    if (input.host !== undefined) changes.host = input.host
    if (input.port !== undefined) changes.port = input.port
    if (input.credentialId !== undefined) {
      changes.credentialId = input.credentialId
    }
    if (input.hostKey !== undefined) {
      changes.hostKeyFingerprint = input.hostKey.fingerprint
      changes.hostKeyAlgorithm = input.hostKey.algorithm
    }
    const row = await updateServer(userId, current.id, changes)
    return toServer(row, available, await groupsByServer(userId))
  },

  async delete({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshServerInput.delete>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const deleted = await deleteServer(userId, input.id)
    return { id: deleted.id, success: true }
  },

  async scanHostKey({
    context,
    input,
    client = defaultSshClient,
  }: {
    context: Context
    input: z.infer<typeof sshServerInput.scanHostKey>
    client?: SshClient
  }) {
    assertSshEnabled()
    requireUserId(context)
    return await scanHostKeyOf(input.host, input.port, client)
  },

  async usage({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof sshServerInput.usage>
  }) {
    assertSshEnabled()
    const userId = requireUserId(context)
    const cursor = decodeKeysetCursor(input.cursor)
    // The caller's own calls, and anyone's calls on a server they own.
    const filters = [
      or(eq(sshUsage.userId, userId), eq(sshUsage.serverOwnerId, userId)),
    ]
    if (input.serverId !== undefined) {
      filters.push(eq(sshUsage.serverId, input.serverId))
    }
    const rows = await withKeysetPagination(
      db
        .select({
          usage: sshUsage,
          caller: { id: user.id, name: user.name },
        })
        .from(sshUsage)
        .leftJoin(user, eq(user.id, sshUsage.userId))
        .$dynamic(),
      {
        orderColumns: [sshUsage.createdAt, sshUsage.id],
        cursor,
        filters,
        limit: input.limit + 1,
      }
    )
    const { page, hasMore, lastRow } = paginate(rows, input.limit)
    return {
      entries: page.map(toUsageEntry),
      nextCursor: nextUsageCursor(hasMore, lastRow),
    }
  },

  /** Deletes the SSH usage entries older than the retention period. */
  async purgeUsage(): Promise<number> {
    const cutoff = new Date(
      Date.now() - USAGE_RETENTION_DAYS * 24 * 60 * 60 * 1000
    )
    const rows = await db
      .delete(sshUsage)
      .where(lt(sshUsage.createdAt, cutoff))
      .returning({ id: sshUsage.id })
    return rows.length
  },
}
