import { db } from "@nonete/db"
import {
  organization,
  type SshServer,
  type SshServerGroup,
  sshServer,
  sshServerGroup,
  sshServerGroupMember,
  sshServerGroupShare,
} from "@nonete/db/schema"
import { and, eq, inArray, ne } from "drizzle-orm"
import type { z } from "zod"
import { errors } from "#errors"
import {
  organizationsOf,
  type SharedOrganization,
} from "#shared/organizations/shares"
import { toIso } from "#shared/procedures/dates"
import { assertFound } from "#shared/procedures/not-found"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import type { sshGroupOutput } from "#v1/ssh-group/output"

// Reading and writing one user's SSH server groups, for the `v1.sshGroup`
// procedures (from the browser) and the MCP's `ssh_save_group` and
// `ssh_delete_group` (with an API key). A group holds only its owner's own
// servers; sharing it is done from the browser only. Each write pushes `ssh`
// to everyone who sees the group, by both paths.

type GroupOutput = z.infer<typeof sshGroupOutput.group>

export const GROUP_NOT_FOUND = "Grupo de servidores no encontrado"
const DUPLICATE_NAME = "Ya tienes un grupo de servidores con ese nombre"

/** A group as read with its servers and the organizations it is shared with. */
export type LoadedGroup = SshServerGroup & {
  members: { server: SshServer | null }[]
  shares: { organization: SharedOrganization | null }[]
}

const WITH = {
  members: { with: { server: true } },
  shares: { with: { organization: true } },
} as const

export async function groupsOf(userId: string): Promise<LoadedGroup[]> {
  return await db.query.sshServerGroup.findMany({
    where: { userId },
    with: WITH,
    orderBy: { name: "asc" },
  })
}

export async function findOwnedGroup(
  userId: string,
  id: string
): Promise<LoadedGroup> {
  const row = await db.query.sshServerGroup.findFirst({
    where: { id, userId },
    with: WITH,
  })
  return assertFound(row, GROUP_NOT_FOUND)
}

function serversOf(group: LoadedGroup): { id: string; name: string }[] {
  const servers: { id: string; name: string }[] = []
  for (const member of group.members) {
    if (member.server === null) continue
    servers.push({ id: member.server.id, name: member.server.name })
  }
  return servers.toSorted((a, b) => a.name.localeCompare(b.name, "es"))
}

export function toGroup(group: LoadedGroup): GroupOutput {
  return {
    id: group.id,
    name: group.name,
    description: group.description,
    servers: serversOf(group),
    organizations: organizationsOf(group.shares),
    createdAt: toIso(group.createdAt),
    updatedAt: toIso(group.updatedAt),
  }
}

export async function assertGroupNameFree(
  userId: string,
  name: string,
  exceptId: string | null
): Promise<void> {
  const [existing] = await db
    .select({ id: sshServerGroup.id })
    .from(sshServerGroup)
    .where(
      and(eq(sshServerGroup.userId, userId), eq(sshServerGroup.name, name))
    )
  if (existing && existing.id !== exceptId) {
    throw errors.CONFLICT({ message: DUPLICATE_NAME })
  }
}

/**
 * Throws `CONFLICT` when another group named `name` is already shared with
 * one of `organizationIds`: within an organization a shared group's name is
 * part of its servers' addresses.
 */
export async function assertSharedGroupNameFree(
  name: string,
  organizationIds: string[],
  groupId: string
): Promise<void> {
  if (organizationIds.length === 0) return
  const [taken] = await db
    .select({ organizationName: organization.name })
    .from(sshServerGroupShare)
    .innerJoin(
      sshServerGroup,
      eq(sshServerGroup.id, sshServerGroupShare.groupId)
    )
    .innerJoin(
      organization,
      eq(organization.id, sshServerGroupShare.organizationId)
    )
    .where(
      and(
        inArray(sshServerGroupShare.organizationId, organizationIds),
        eq(sshServerGroup.name, name),
        ne(sshServerGroup.id, groupId)
      )
    )
    .limit(1)
  if (taken === undefined) return
  throw errors.CONFLICT({
    message: `Ya hay un grupo de servidores llamado ${name} compartido con ${taken.organizationName}`,
  })
}

/** `NOT_FOUND` unless every id in `serverIds` is one of `userId`'s servers. */
export async function assertOwnServers(
  userId: string,
  serverIds: string[]
): Promise<void> {
  if (serverIds.length === 0) return
  const rows = await db
    .select({ id: sshServer.id })
    .from(sshServer)
    .where(and(eq(sshServer.userId, userId), inArray(sshServer.id, serverIds)))
  if (rows.length === serverIds.length) return
  throw errors.NOT_FOUND({ message: "Servidor SSH no encontrado" })
}

/** The ids of `userId`'s servers named `names`, or `NOT_FOUND` naming one. */
export async function ownServerIdsByName(
  userId: string,
  names: string[]
): Promise<string[]> {
  const wanted = [...new Set(names)]
  if (wanted.length === 0) return []
  const rows = await db
    .select({ id: sshServer.id, name: sshServer.name })
    .from(sshServer)
    .where(and(eq(sshServer.userId, userId), inArray(sshServer.name, wanted)))
  const ids = new Map(rows.map((row) => [row.name, row.id]))
  const missing = wanted.find((name) => !ids.has(name))
  if (missing !== undefined) {
    throw errors.NOT_FOUND({
      message: `${missing} isn't one of your SSH servers: a group holds only your own servers.`,
    })
  }
  return wanted.map((name) => ids.get(name) ?? "")
}

type GroupChanges = {
  name?: string
  description?: string | null
  serverIds?: string[]
}

/** A group as the live notifier reaches who sees it and its servers. */
export function groupTarget(userId: string, id: string): LiveTarget {
  return { kind: "ssh_group", id, ownerId: userId }
}

function writtenRow(row: SshServerGroup | undefined): SshServerGroup {
  if (row) return row
  throw errors.INTERNAL_SERVER_ERROR({
    message: "SSH server group write returned no row",
  })
}

/** Inserts a group of `userId`'s with its servers, in one transaction. */
export async function insertGroup(
  userId: string,
  data: { name: string; description: string | null; serverIds: string[] }
): Promise<string> {
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(sshServerGroup)
      .values({ userId, name: data.name, description: data.description })
      .returning()
    const group = writtenRow(row)
    if (data.serverIds.length > 0) {
      await tx
        .insert(sshServerGroupMember)
        .values(
          data.serverIds.map((serverId) => ({ groupId: group.id, serverId }))
        )
    }
    return group.id
  })
  liveNotifier().publish({
    targets: [groupTarget(userId, id)],
    topics: ["ssh"],
  })
  return id
}

/**
 * Changes a group of `userId`'s; a server list replaces its servers. Its
 * shares stay, so who sees the group after is who lost or gained a server.
 */
export async function updateGroup(
  userId: string,
  id: string,
  changes: GroupChanges
): Promise<void> {
  await db.transaction(async (tx) => {
    const columns: { name?: string; description?: string | null } = {}
    if (changes.name !== undefined) columns.name = changes.name
    if (changes.description !== undefined) {
      columns.description = changes.description
    }
    if (Object.keys(columns).length > 0) {
      await tx
        .update(sshServerGroup)
        .set(columns)
        .where(
          and(eq(sshServerGroup.id, id), eq(sshServerGroup.userId, userId))
        )
    }
    const { serverIds } = changes
    if (serverIds === undefined) return
    await tx
      .delete(sshServerGroupMember)
      .where(eq(sshServerGroupMember.groupId, id))
    if (serverIds.length === 0) return
    await tx
      .insert(sshServerGroupMember)
      .values(serverIds.map((serverId) => ({ groupId: id, serverId })))
  })
  liveNotifier().publish({
    targets: [groupTarget(userId, id)],
    topics: ["ssh"],
  })
}

/**
 * Deletes a group of `userId`'s; its servers stay. Who saw it is read first:
 * its shares go with it.
 */
export async function deleteGroup(userId: string, id: string) {
  const audience = await liveNotifier().audience([groupTarget(userId, id)])
  const [row] = await db
    .delete(sshServerGroup)
    .where(and(eq(sshServerGroup.id, id), eq(sshServerGroup.userId, userId)))
    .returning({ id: sshServerGroup.id })
  const deleted = assertFound(row, GROUP_NOT_FOUND)
  liveNotifier().publish({
    users: new Set([userId, ...audience]),
    topics: ["ssh"],
  })
  return deleted
}

/** What `ssh_save_group` takes. */
export type SaveGroupInput = {
  name: string
  description?: string
  servers?: string[]
}

function descriptionOf(value: string | undefined): string | null | undefined {
  if (value === undefined) return undefined
  if (value === "") return null
  return value
}

/** A group `ssh_save_group` saved, and whether it was new. */
export type SavedGroup = { group: GroupOutput; created: boolean }

/**
 * Creates or updates `userId`'s group named `input.name`: a server list
 * replaces its servers, and what the input leaves out keeps its value.
 */
export async function saveGroupByName(
  userId: string,
  input: SaveGroupInput
): Promise<SavedGroup> {
  const serverIds =
    input.servers === undefined
      ? undefined
      : await ownServerIdsByName(userId, input.servers)
  const current = await db.query.sshServerGroup.findFirst({
    where: { userId, name: input.name },
  })
  if (current === undefined) {
    const id = await insertGroup(userId, {
      name: input.name,
      description: descriptionOf(input.description) ?? null,
      serverIds: serverIds ?? [],
    })
    return { group: toGroup(await findOwnedGroup(userId, id)), created: true }
  }
  await updateGroup(userId, current.id, {
    description: descriptionOf(input.description),
    serverIds,
  })
  return {
    group: toGroup(await findOwnedGroup(userId, current.id)),
    created: false,
  }
}

/** Deletes `userId`'s group named `name`, keeping its servers. */
export async function deleteGroupByName(
  userId: string,
  name: string
): Promise<{ id: string }> {
  const current = await db.query.sshServerGroup.findFirst({
    where: { userId, name },
  })
  if (current === undefined) {
    throw errors.NOT_FOUND({
      message: `${name} isn't one of your server groups: ssh_servers lists them.`,
    })
  }
  return await deleteGroup(userId, current.id)
}
