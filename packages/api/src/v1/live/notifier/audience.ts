import { db } from "@nonete/db"
import {
  contentRepositoryShare,
  mcpServerShare,
  member,
  openApiShare,
  secretShare,
  sshCredentialShare,
  sshServerGroupMember,
  sshServerGroupShare,
} from "@nonete/db/schema"
import { eq, inArray } from "drizzle-orm"

/**
 * Something whose change reaches more than its owner: a user's resource,
 * seen by the members of the organizations it is shared with, or an
 * organization, seen by its members.
 */
export type LiveTarget =
  | {
      kind:
        | "ssh_server"
        | "ssh_group"
        | "ssh_credential"
        | "api"
        | "secret"
        | "repository"
        | "mcp_server"
      id: string
      ownerId: string
    }
  | { kind: "organization"; id: string }

/**
 * The organizations a resource is shared with right now; for an SSH server,
 * those of every group holding it. The owner's membership isn't checked:
 * telling a member whose share isn't visible only costs them a refetch.
 */
async function sharedWith(target: LiveTarget): Promise<string[]> {
  const organizationId = (rows: { organizationId: string }[]) =>
    rows.map((row) => row.organizationId)
  switch (target.kind) {
    case "organization":
      return [target.id]
    case "ssh_server":
      return organizationId(
        await db
          .select({ organizationId: sshServerGroupShare.organizationId })
          .from(sshServerGroupMember)
          .innerJoin(
            sshServerGroupShare,
            eq(sshServerGroupShare.groupId, sshServerGroupMember.groupId)
          )
          .where(eq(sshServerGroupMember.serverId, target.id))
      )
    case "ssh_group":
      return organizationId(
        await db
          .select({ organizationId: sshServerGroupShare.organizationId })
          .from(sshServerGroupShare)
          .where(eq(sshServerGroupShare.groupId, target.id))
      )
    case "ssh_credential":
      return organizationId(
        await db
          .select({ organizationId: sshCredentialShare.organizationId })
          .from(sshCredentialShare)
          .where(eq(sshCredentialShare.credentialId, target.id))
      )
    case "api":
      return organizationId(
        await db
          .select({ organizationId: openApiShare.organizationId })
          .from(openApiShare)
          .where(eq(openApiShare.apiId, target.id))
      )
    case "secret":
      return organizationId(
        await db
          .select({ organizationId: secretShare.organizationId })
          .from(secretShare)
          .where(eq(secretShare.secretId, target.id))
      )
    case "repository":
      return organizationId(
        await db
          .select({ organizationId: contentRepositoryShare.organizationId })
          .from(contentRepositoryShare)
          .where(eq(contentRepositoryShare.repositoryId, target.id))
      )
    case "mcp_server":
      return organizationId(
        await db
          .select({ organizationId: mcpServerShare.organizationId })
          .from(mcpServerShare)
          .where(eq(mcpServerShare.serverId, target.id))
      )
  }
}

/**
 * Everyone who sees `targets` right now: each resource's owner and the
 * members of every organization it is shared with, and every member of each
 * organization. Without duplicates.
 */
export async function liveAudience(targets: LiveTarget[]): Promise<string[]> {
  const users = new Set<string>()
  const organizations = new Set<string>()
  for (const target of targets) {
    if (target.kind !== "organization") users.add(target.ownerId)
    for (const id of await sharedWith(target)) organizations.add(id)
  }
  if (organizations.size > 0) {
    const members = await db
      .select({ userId: member.userId })
      .from(member)
      .where(inArray(member.organizationId, [...organizations]))
    for (const row of members) users.add(row.userId)
  }
  return [...users]
}
