import { db } from "@nonete/db"
import {
  member,
  organization,
  type SshCredential,
  type SshServer,
  sshCredential,
  sshServer,
  sshServerGroup,
  sshServerGroupMember,
  sshServerGroupShare,
  user,
} from "@nonete/db/schema"
import { and, asc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import {
  notOwnedBy,
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import { asViewer, type Viewer } from "#shared/api-keys/request"
import {
  type SharedOrganization,
  sharedAddress,
} from "#shared/organizations/shares"
import { decryptCredentialSecret } from "#shared/ssh/credential-secret"
import {
  sharedCredentialReference,
  sharedCredentialsOf,
} from "#shared/ssh/credential-sharing"

// Who may use which SSH server and credential. A server logs in with its
// owner's own credential or one shared with its owner, checked every time
// rather than on save, so an ended share takes effect on the next call. Other
// users reach a server only through a group of its owner's shared with one of
// their organizations, while both still belong to it, and call it
// `<organization>/<group>/<server>`.

/** A credential a user may pick for their servers, and how they refer to it. */
export type AvailableCredential = {
  credential: SshCredential
  reference: string
}

export type ServerStatus =
  | "usable"
  | "no-credential"
  | "credential-unavailable"
  | "credential-unreadable"

/** The credentials `userId` may log in with: their own, then shared ones. */
export async function credentialsAvailableTo(
  userId: string
): Promise<Map<string, AvailableCredential>> {
  const own = await db
    .select()
    .from(sshCredential)
    .where(eq(sshCredential.userId, userId))
  const shared = await sharedCredentialsOf(userId)
  const available = new Map<string, AvailableCredential>()
  for (const row of own) {
    available.set(row.id, { credential: row, reference: row.name })
  }
  for (const each of shared) {
    if (available.has(each.credential.id)) continue
    available.set(each.credential.id, {
      credential: each.credential,
      reference: sharedCredentialReference(
        each.organization.slug,
        each.credential.name
      ),
    })
  }
  return available
}

/** The credential `reference` names among `available`, or `undefined`. */
export function credentialByReference(
  available: Map<string, AvailableCredential>,
  reference: string
): AvailableCredential | undefined {
  for (const each of available.values()) {
    if (each.reference === reference) return each
  }
  return undefined
}

/** Whether `server` can run commands, given its owner's credentials. */
export function statusOf(
  server: Pick<SshServer, "credentialId">,
  available: Map<string, AvailableCredential>
): { status: ServerStatus; credential: AvailableCredential | null } {
  if (server.credentialId === null) {
    return { status: "no-credential", credential: null }
  }
  const credential = available.get(server.credentialId)
  if (credential === undefined) {
    return { status: "credential-unavailable", credential: null }
  }
  if (decryptCredentialSecret(credential.credential) === null) {
    return { status: "credential-unreadable", credential }
  }
  return { status: "usable", credential }
}

/** A server of another user's that reaches a user through a shared group. */
export type SharedServer = {
  server: SshServer
  group: { id: string; name: string }
  organization: SharedOrganization
  ownerName: string
}

/** How a shared server is called: `<organization>/<group>/<server>`. */
export function sharedServerAddress(shared: {
  organization: { slug: string }
  group: { name: string }
  server: { name: string }
}): string {
  return sharedAddress(
    shared.organization.slug,
    shared.group.name,
    shared.server.name
  )
}

const ownerMembership = alias(member, "ssh_group_owner_member")

/**
 * The servers of the groups shared with `userId`, once per organization and
 * group they come through, by organization slug, group and server name.
 * The user's own groups are among them only for a key that leaves personal
 * resources out. A bare user id reads with no key.
 */
export async function sharedServersOf(
  viewerOrUserId: Viewer | string
): Promise<SharedServer[]> {
  const viewer = asViewer(viewerOrUserId)
  if (reachesNoOrganization(viewer)) return []
  return await db
    .select({
      server: sshServer,
      group: { id: sshServerGroup.id, name: sshServerGroup.name },
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      ownerName: user.name,
    })
    .from(sshServerGroupShare)
    .innerJoin(
      member,
      viewerMembership(viewer, sshServerGroupShare.organizationId)
    )
    .innerJoin(
      sshServerGroup,
      and(
        eq(sshServerGroup.id, sshServerGroupShare.groupId),
        notOwnedBy(viewer, sshServerGroup.userId)
      )
    )
    .innerJoin(
      ownerMembership,
      and(
        eq(ownerMembership.organizationId, sshServerGroupShare.organizationId),
        eq(ownerMembership.userId, sshServerGroup.userId)
      )
    )
    .innerJoin(
      sshServerGroupMember,
      eq(sshServerGroupMember.groupId, sshServerGroup.id)
    )
    .innerJoin(
      sshServer,
      and(
        eq(sshServer.id, sshServerGroupMember.serverId),
        eq(sshServer.userId, sshServerGroup.userId)
      )
    )
    .innerJoin(
      organization,
      eq(organization.id, sshServerGroupShare.organizationId)
    )
    .innerJoin(user, eq(user.id, sshServerGroup.userId))
    .orderBy(
      asc(organization.slug),
      asc(sshServerGroup.name),
      asc(sshServer.name)
    )
}

/**
 * The credentials of every owner among `servers`, so each shared server's
 * status is computed with its own owner's access.
 */
export async function credentialsOfOwners(
  servers: { server: SshServer }[]
): Promise<Map<string, Map<string, AvailableCredential>>> {
  const owners = [...new Set(servers.map((each) => each.server.userId))]
  const byOwner = new Map<string, Map<string, AvailableCredential>>()
  for (const owner of owners) {
    byOwner.set(owner, await credentialsAvailableTo(owner))
  }
  return byOwner
}

/** A server a user may run commands on, as they wrote it. */
export type ResolvedServer = {
  server: SshServer
  address: string
  /** The server owner's credentials, to check and log in with. */
  available: Map<string, AvailableCredential>
}

/**
 * The server `address` names for the viewer: one of their own by name, or
 * `<organization>/<group>/<server>` of a shared group. `null` when none. A
 * bare user id reads with no key.
 */
export async function resolveServer(
  viewerOrUserId: Viewer | string,
  address: string
): Promise<ResolvedServer | null> {
  const viewer = asViewer(viewerOrUserId)
  const { userId } = viewer
  if (!address.includes("/")) {
    if (!viewer.personal) return null
    const own = await db.query.sshServer.findFirst({
      where: { userId, name: address },
    })
    if (own === undefined) return null
    return {
      server: own,
      address,
      available: await credentialsAvailableTo(userId),
    }
  }
  const shared = await sharedServersOf(viewer)
  const match = shared.find((each) => sharedServerAddress(each) === address)
  if (match === undefined) return null
  return {
    server: match.server,
    address,
    available: await credentialsAvailableTo(match.server.userId),
  }
}
