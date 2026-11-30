import { db } from "@nonete/db"
import {
  type SshServer,
  sshServer,
  sshServerGroup,
  sshServerGroupMember,
} from "@nonete/db/schema"
import { and, asc, eq } from "drizzle-orm"
import type { z } from "zod"
import { errors } from "#errors"
import { defaultSshClient, type SshClient, SshFailure } from "#lib/ssh/client"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { assertFound } from "#shared/procedures/not-found"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import { normalizeHost } from "#v1/ssh-server/input"
import type { sshServerOutput } from "#v1/ssh-server/output"
import {
  type AvailableCredential,
  credentialByReference,
  credentialsAvailableTo,
  statusOf,
} from "#v1/ssh-server/store/access"

// Reading and writing one user's SSH servers, for the `v1.sshServer`
// procedures (from the browser) and the MCP's `ssh_save_server` and
// `ssh_delete_server` (with an API key). Every write filters by owner, and a
// server's credential must be one its owner may use. Each write pushes `ssh`
// to everyone who sees the server, by both paths.

type ServerOutput = z.infer<typeof sshServerOutput.server>
type GroupRef = { id: string; name: string }

export const SERVER_NOT_FOUND = "Servidor SSH no encontrado"
const DUPLICATE_NAME = "Ya tienes un servidor SSH con ese nombre"
const CREDENTIAL_NOT_FOUND = "Credencial SSH no encontrada"

/** The columns a server is written with. */
export type ServerData = {
  name: string
  description: string | null
  host: string
  port: number
  hostKeyFingerprint: string
  hostKeyAlgorithm: string | null
  credentialId: string
}

export async function findOwnedServer(
  userId: string,
  id: string
): Promise<SshServer> {
  const row = await db.query.sshServer.findFirst({ where: { id, userId } })
  return assertFound(row, SERVER_NOT_FOUND)
}

export async function assertServerNameFree(
  userId: string,
  name: string,
  exceptId: string | null
): Promise<void> {
  const [existing] = await db
    .select({ id: sshServer.id })
    .from(sshServer)
    .where(and(eq(sshServer.userId, userId), eq(sshServer.name, name)))
  if (existing && existing.id !== exceptId) {
    throw errors.CONFLICT({ message: DUPLICATE_NAME })
  }
}

/** `credentialId` among what `available` holds, or `NOT_FOUND`. */
export function assertCredentialAvailable(
  available: Map<string, AvailableCredential>,
  credentialId: string
): AvailableCredential {
  const credential = available.get(credentialId)
  if (credential === undefined) {
    throw errors.NOT_FOUND({ message: CREDENTIAL_NOT_FOUND })
  }
  return credential
}

/** The caller's groups each of their servers is in, by group name. */
export async function groupsByServer(
  userId: string
): Promise<Map<string, GroupRef[]>> {
  const rows = await db
    .select({
      serverId: sshServerGroupMember.serverId,
      id: sshServerGroup.id,
      name: sshServerGroup.name,
    })
    .from(sshServerGroupMember)
    .innerJoin(
      sshServerGroup,
      eq(sshServerGroup.id, sshServerGroupMember.groupId)
    )
    .where(eq(sshServerGroup.userId, userId))
    .orderBy(asc(sshServerGroup.name))
  const groups = new Map<string, GroupRef[]>()
  for (const row of rows) {
    const list = groups.get(row.serverId) ?? []
    list.push({ id: row.id, name: row.name })
    groups.set(row.serverId, list)
  }
  return groups
}

function credentialOutput(credential: AvailableCredential | null) {
  if (credential === null) return null
  return {
    id: credential.credential.id,
    name: credential.credential.name,
    reference: credential.reference,
    username: credential.credential.username,
  }
}

/** A server of the caller's as the procedures and tools show it. */
export function toServer(
  row: SshServer,
  available: Map<string, AvailableCredential>,
  groups: Map<string, GroupRef[]>
): ServerOutput {
  const { status, credential } = statusOf(row, available)
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    host: row.host,
    port: row.port,
    hostKeyFingerprint: row.hostKeyFingerprint,
    hostKeyAlgorithm: row.hostKeyAlgorithm,
    status,
    credential: credentialOutput(credential),
    groups: groups.get(row.id) ?? [],
    lastUsedAt: toIsoOrNull(row.lastUsedAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

/** A server as the live notifier reaches who sees it. */
function serverTarget(userId: string, id: string): LiveTarget {
  return { kind: "ssh_server", id, ownerId: userId }
}

function writtenRow(row: SshServer | undefined): SshServer {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({
    message: "SSH server write returned no row",
  })
}

export async function insertServer(
  userId: string,
  data: ServerData
): Promise<SshServer> {
  const [row] = await db
    .insert(sshServer)
    .values({ userId, ...data })
    .returning()
  const server = writtenRow(row)
  liveNotifier().publish({
    targets: [serverTarget(userId, server.id)],
    topics: ["ssh"],
  })
  return server
}

export async function updateServer(
  userId: string,
  id: string,
  changes: Partial<ServerData>
): Promise<SshServer> {
  const [row] = await db
    .update(sshServer)
    .set(changes)
    .where(and(eq(sshServer.id, id), eq(sshServer.userId, userId)))
    .returning()
  const server = writtenRow(row)
  liveNotifier().publish({
    targets: [serverTarget(userId, server.id)],
    topics: ["ssh"],
  })
  return server
}

/**
 * Deletes one of `userId`'s servers; its groups drop it, its log stays.
 * Who saw it is read first: the groups that shared it drop it too.
 */
export async function deleteServer(userId: string, id: string) {
  const audience = await liveNotifier().audience([serverTarget(userId, id)])
  const [row] = await db
    .delete(sshServer)
    .where(and(eq(sshServer.id, id), eq(sshServer.userId, userId)))
    .returning({ id: sshServer.id })
  const deleted = assertFound(row, SERVER_NOT_FOUND)
  liveNotifier().publish({
    users: new Set([userId, ...audience]),
    topics: ["ssh"],
  })
  return deleted
}

/** The key `host` presents, as a `BAD_GATEWAY` when it can't be read. */
export async function scanHostKeyOf(
  host: string,
  port: number,
  client: SshClient = defaultSshClient
) {
  try {
    return await client.scanHostKey(host, port)
  } catch (error) {
    if (error instanceof SshFailure) {
      throw errors.BAD_GATEWAY({ message: error.message })
    }
    throw error
  }
}

/** What `ssh_save_server` takes. */
export type SaveServerInput = {
  name: string
  description?: string
  host?: string
  port?: number
  credential?: string
  hostKey?: string
}

/** What `ssh_save_server` stored. */
export type SavedServer = {
  server: ServerOutput
  created: boolean
  /** Whether the host key was read from the server on this call. */
  scanned: boolean
}

function hostOf(value: string): string {
  const normalized = normalizeHost(value)
  if (normalized.ok) return normalized.host
  throw errors.BAD_REQUEST({ message: normalized.message })
}

function descriptionOf(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === "") return null
  return value
}

function credentialOf(
  available: Map<string, AvailableCredential>,
  reference: string | undefined
): AvailableCredential | undefined {
  if (reference === undefined) return undefined
  const credential = credentialByReference(available, reference)
  if (credential !== undefined) return credential
  throw errors.NOT_FOUND({
    message: `You have no SSH credential ${reference}: ssh_credentials lists the ones you can use.`,
  })
}

async function hostKeyFor(
  host: string,
  port: number,
  fingerprint: string | undefined,
  client: SshClient
): Promise<{ hostKeyFingerprint: string; hostKeyAlgorithm: string | null }> {
  if (fingerprint !== undefined) {
    return { hostKeyFingerprint: fingerprint, hostKeyAlgorithm: null }
  }
  const scanned = await scanHostKeyOf(host, port, client)
  return {
    hostKeyFingerprint: scanned.fingerprint,
    hostKeyAlgorithm: scanned.algorithm,
  }
}

async function createByName(
  userId: string,
  input: SaveServerInput,
  available: Map<string, AvailableCredential>,
  client: SshClient
): Promise<SavedServer> {
  if (input.host === undefined || input.credential === undefined) {
    throw errors.BAD_REQUEST({
      message: `You have no server ${input.name}: creating it needs host and credential.`,
    })
  }
  const host = hostOf(input.host)
  const port = input.port ?? 22
  const credential = credentialOf(available, input.credential)
  if (credential === undefined) {
    throw errors.NOT_FOUND({ message: CREDENTIAL_NOT_FOUND })
  }
  const hostKey = await hostKeyFor(host, port, input.hostKey, client)
  const row = await insertServer(userId, {
    name: input.name,
    description: descriptionOf(input.description) ?? null,
    host,
    port,
    ...hostKey,
    credentialId: credential.credential.id,
  })
  return {
    server: toServer(row, available, new Map()),
    created: true,
    scanned: input.hostKey === undefined,
  }
}

/**
 * Creates or updates `userId`'s server named `input.name`: what the input
 * leaves out keeps its stored value, and a new host or port without a
 * `hostKey` has its key read from the server, as on create.
 */
export async function saveServerByName(
  userId: string,
  input: SaveServerInput,
  client: SshClient = defaultSshClient
): Promise<SavedServer> {
  const available = await credentialsAvailableTo(userId)
  const current = await db.query.sshServer.findFirst({
    where: { userId, name: input.name },
  })
  if (current === undefined) {
    return await createByName(userId, input, available, client)
  }
  const credential = credentialOf(available, input.credential)
  const host = input.host === undefined ? current.host : hostOf(input.host)
  const port = input.port === undefined ? current.port : input.port
  const moved = host !== current.host || port !== current.port
  const changes: Partial<ServerData> = { host, port }
  const description = descriptionOf(input.description)
  if (description !== undefined) changes.description = description
  if (credential !== undefined) changes.credentialId = credential.credential.id
  if (moved || input.hostKey !== undefined) {
    Object.assign(changes, await hostKeyFor(host, port, input.hostKey, client))
  }
  const row = await updateServer(userId, current.id, changes)
  return {
    server: toServer(row, available, await groupsByServer(userId)),
    created: false,
    scanned: moved && input.hostKey === undefined,
  }
}

/** Deletes `userId`'s server named `name`. */
export async function deleteServerByName(
  userId: string,
  name: string
): Promise<{ id: string }> {
  const current = await db.query.sshServer.findFirst({
    where: { userId, name },
  })
  if (current === undefined) {
    throw errors.NOT_FOUND({
      message: `${name} isn't one of your SSH servers: ssh_servers lists them.`,
    })
  }
  return await deleteServer(userId, current.id)
}
