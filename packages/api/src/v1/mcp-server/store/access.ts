import { db } from "@nonete/db"
import {
  type McpServer,
  mcpServer,
  mcpServerShare,
  member,
  organization,
  user,
} from "@nonete/db/schema"
import { and, asc, eq, inArray, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { errors } from "#errors"
import {
  notOwnedBy,
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import type { Viewer } from "#shared/api-keys/request"
import {
  type SharedOrganization,
  sharedAddress,
} from "#shared/organizations/shares"

// Which hosted servers a user can use, and by what address. Their own while
// they are an admin, and those shared with them through an organization
// while both they and the owner are members of it and the owner is still an
// admin: a membership or a role ended by any path hides it at once.

/**
 * The user a server is resolved for, with the organizations and own servers
 * their request reaches (`Viewer`'s fields; everything without an API key).
 */
export type Caller = {
  id: string
  name: string
  role: string | null | undefined
  organizations: string[] | null
  personal: boolean
}

function viewerOfCaller(caller: Caller): Viewer {
  return {
    userId: caller.id,
    organizations: caller.organizations,
    personal: caller.personal,
  }
}

/** A server the caller can use, with how they address it. */
export type UsableServer = {
  server: McpServer
  address: string
  ownerName: string
  /** The organization it comes through; null for the caller's own. */
  organization: SharedOrganization | null
}

const ownerMembership = alias(member, "mcp_server_owner_member")

async function sharedServersOf(viewer: Viewer): Promise<UsableServer[]> {
  if (reachesNoOrganization(viewer)) return []
  const rows = await db
    .select({
      server: mcpServer,
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      ownerName: user.name,
    })
    .from(mcpServerShare)
    .innerJoin(member, viewerMembership(viewer, mcpServerShare.organizationId))
    .innerJoin(
      mcpServer,
      and(
        eq(mcpServer.id, mcpServerShare.serverId),
        notOwnedBy(viewer, mcpServer.userId)
      )
    )
    .innerJoin(
      ownerMembership,
      and(
        eq(ownerMembership.organizationId, mcpServerShare.organizationId),
        eq(ownerMembership.userId, mcpServer.userId)
      )
    )
    .innerJoin(organization, eq(organization.id, mcpServerShare.organizationId))
    .innerJoin(user, and(eq(user.id, mcpServer.userId), eq(user.role, "admin")))
    .orderBy(asc(organization.slug), asc(mcpServer.name))
  return rows.map((row) => ({
    server: row.server,
    address: sharedAddress(row.organization.slug, row.server.name),
    ownerName: row.ownerName,
    organization: row.organization,
  }))
}

async function ownServersOf(caller: Caller): Promise<UsableServer[]> {
  if (caller.role !== "admin" || !caller.personal) return []
  const rows = await db.query.mcpServer.findMany({
    where: { userId: caller.id },
    orderBy: { name: "asc" },
  })
  return rows.map((server) => ({
    server,
    address: server.name,
    ownerName: caller.name,
    organization: null,
  }))
}

/** Every server `caller` can use: their own first, then the shared ones. */
export async function usableServers(caller: Caller): Promise<UsableServer[]> {
  const [own, shared] = await Promise.all([
    ownServersOf(caller),
    sharedServersOf(viewerOfCaller(caller)),
  ])
  return [...own, ...shared]
}

/** The server `caller` reaches at `address`, or null. */
export async function findUsable(
  caller: Caller,
  address: string
): Promise<UsableServer | null> {
  const servers = await usableServers(caller)
  const found = servers.find((usable) => usable.address === address)
  return found ?? null
}

/**
 * Throws `CONFLICT` when another server named `name` is already shared with
 * one of `organizationIds`: within an organization a shared server's name is
 * its address.
 */
export async function assertSharedNameFree(
  name: string,
  organizationIds: string[],
  serverId: string
): Promise<void> {
  if (organizationIds.length === 0) return
  const [taken] = await db
    .select({ organizationName: organization.name })
    .from(mcpServerShare)
    .innerJoin(mcpServer, eq(mcpServer.id, mcpServerShare.serverId))
    .innerJoin(organization, eq(organization.id, mcpServerShare.organizationId))
    .where(
      and(
        inArray(mcpServerShare.organizationId, organizationIds),
        eq(mcpServer.name, name),
        ne(mcpServer.id, serverId)
      )
    )
    .limit(1)
  if (taken === undefined) return
  throw errors.CONFLICT({
    message: `Ya hay un servidor MCP llamado ${name} compartido con ${taken.organizationName}`,
  })
}
