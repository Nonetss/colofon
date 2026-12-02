import { db } from "@nonete/db"
import {
  contentRepositoryShare,
  member,
  type NoticeResourceKind,
  openApiShare,
  organization,
  sshServerGroup,
  sshServerGroupMember,
  sshServerGroupShare,
  user,
} from "@nonete/db/schema"
import { and, asc, eq } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import {
  reachesNoOrganization,
  viewerMembership,
} from "#shared/api-keys/membership"
import { asViewer, type Viewer } from "#shared/api-keys/request"
import { audienceOfUser } from "#v1/content/clones/reader"
import { findRow, sharedRepositoriesOf } from "#v1/content/repositories/store"
import { resolveApi } from "#v1/openapi/store/access"
import { resolveServer } from "#v1/ssh-server/store/access"

// The resources a notice may be about, as the MCP names them for a user:
// SSH servers and groups, APIs and repositories. A notice about one reaches
// everyone who can use it, across the organizations it is shared with, and
// shows with the tools that act on it while it is in force.

/** A resource a user can use, as a notice stores it. */
export type NoticeResource = {
  kind: NoticeResourceKind
  id: string
  /** Its own name (or a repository's slug), the same for every viewer. */
  name: string
  /** Null for a platform repository. */
  ownerId: string | null
}

/** A resource notices are stored against. */
export type RelatedResource = { kind: NoticeResourceKind; id: string }

/** Someone who can use a resource. */
export type ResourceUser = { id: string; name: string; email: string }

const ownerMembership = alias(member, "notice_resource_owner_member")

/**
 * The resource `name` names for the viewer, as their agent sees it: their
 * own by name, or a shared one by `<organization>/…`. Null when they can't
 * use one of that kind and name. A bare user id reads with no key.
 */
export async function resolveNoticeResource(
  viewerOrUserId: Viewer | string,
  target: { kind: NoticeResourceKind; name: string }
): Promise<NoticeResource | null> {
  const viewer = asViewer(viewerOrUserId)
  if (target.kind === "ssh_server") {
    const resolved = await resolveServer(viewer, target.name)
    if (resolved === null) return null
    const { server } = resolved
    return {
      kind: "ssh_server",
      id: server.id,
      name: server.name,
      ownerId: server.userId,
    }
  }
  if (target.kind === "ssh_group")
    return await resolveGroup(viewer, target.name)
  if (target.kind === "api") {
    const resolved = await resolveApi(viewer, target.name)
    if (resolved === null) return null
    const { api } = resolved
    return { kind: "api", id: api.id, name: api.name, ownerId: api.userId }
  }
  const audience = await audienceOfUser(viewer, {
    sharedWith: sharedRepositoriesOf,
  })
  const row = await findRow(target.name, audience)
  if (row === undefined) return null
  return {
    kind: "repository",
    id: row.id,
    name: row.slug,
    ownerId: row.ownerId,
  }
}

/** A group of the user's by name, or `<organization>/<group>` shared with them. */
async function resolveGroup(
  viewer: Viewer,
  address: string
): Promise<NoticeResource | null> {
  const { userId } = viewer
  const slash = address.indexOf("/")
  if (slash === -1) {
    if (!viewer.personal) return null
    const own = await db.query.sshServerGroup.findFirst({
      where: { userId, name: address },
    })
    if (own === undefined) return null
    return { kind: "ssh_group", id: own.id, name: own.name, ownerId: userId }
  }
  if (reachesNoOrganization(viewer)) return null
  const [shared] = await db
    .select({
      id: sshServerGroup.id,
      name: sshServerGroup.name,
      ownerId: sshServerGroup.userId,
    })
    .from(sshServerGroupShare)
    .innerJoin(
      organization,
      and(
        eq(organization.id, sshServerGroupShare.organizationId),
        eq(organization.slug, address.slice(0, slash))
      )
    )
    .innerJoin(
      sshServerGroup,
      and(
        eq(sshServerGroup.id, sshServerGroupShare.groupId),
        eq(sshServerGroup.name, address.slice(slash + 1))
      )
    )
    .innerJoin(
      member,
      viewerMembership(viewer, sshServerGroupShare.organizationId)
    )
    .innerJoin(
      ownerMembership,
      and(
        eq(ownerMembership.organizationId, sshServerGroupShare.organizationId),
        eq(ownerMembership.userId, sshServerGroup.userId)
      )
    )
    .limit(1)
  if (!shared) return null
  return { kind: "ssh_group", ...shared }
}

/**
 * Everyone who can use `resource`, by name: its owner and the members of
 * every organization it is shared with while the owner is a member (for a
 * server, through any of its owner's groups holding it; for a repository,
 * shared for editing), or every admin for a platform repository.
 */
export async function resourceAudience(
  resource: NoticeResource
): Promise<ResourceUser[]> {
  const columns = { id: user.id, name: user.name, email: user.email }
  if (resource.ownerId === null) {
    return await db
      .select(columns)
      .from(user)
      .where(eq(user.role, "admin"))
      .orderBy(asc(user.name))
  }
  const ownerId = resource.ownerId
  const sharing = await sharingMembers(resource, ownerId)
  const owners = await db.select(columns).from(user).where(eq(user.id, ownerId))
  return distinctByName([...owners, ...sharing])
}

/** The members of the organizations `resource` is shared with. */
async function sharingMembers(
  resource: NoticeResource,
  ownerId: string
): Promise<ResourceUser[]> {
  const columns = { id: user.id, name: user.name, email: user.email }
  if (resource.kind === "ssh_server") {
    return await db
      .select(columns)
      .from(sshServerGroupMember)
      .innerJoin(
        sshServerGroup,
        and(
          eq(sshServerGroup.id, sshServerGroupMember.groupId),
          eq(sshServerGroup.userId, ownerId)
        )
      )
      .innerJoin(
        sshServerGroupShare,
        eq(sshServerGroupShare.groupId, sshServerGroup.id)
      )
      .innerJoin(
        ownerMembership,
        and(
          eq(
            ownerMembership.organizationId,
            sshServerGroupShare.organizationId
          ),
          eq(ownerMembership.userId, ownerId)
        )
      )
      .innerJoin(
        member,
        eq(member.organizationId, sshServerGroupShare.organizationId)
      )
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(sshServerGroupMember.serverId, resource.id))
  }
  if (resource.kind === "ssh_group") {
    return await db
      .select(columns)
      .from(sshServerGroupShare)
      .innerJoin(
        ownerMembership,
        and(
          eq(
            ownerMembership.organizationId,
            sshServerGroupShare.organizationId
          ),
          eq(ownerMembership.userId, ownerId)
        )
      )
      .innerJoin(
        member,
        eq(member.organizationId, sshServerGroupShare.organizationId)
      )
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(sshServerGroupShare.groupId, resource.id))
  }
  if (resource.kind === "api") {
    return await db
      .select(columns)
      .from(openApiShare)
      .innerJoin(
        ownerMembership,
        and(
          eq(ownerMembership.organizationId, openApiShare.organizationId),
          eq(ownerMembership.userId, ownerId)
        )
      )
      .innerJoin(member, eq(member.organizationId, openApiShare.organizationId))
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(openApiShare.apiId, resource.id))
  }
  return await db
    .select(columns)
    .from(contentRepositoryShare)
    .innerJoin(
      ownerMembership,
      and(
        eq(
          ownerMembership.organizationId,
          contentRepositoryShare.organizationId
        ),
        eq(ownerMembership.userId, ownerId)
      )
    )
    .innerJoin(
      member,
      eq(member.organizationId, contentRepositoryShare.organizationId)
    )
    .innerJoin(user, eq(user.id, member.userId))
    .where(
      and(
        eq(contentRepositoryShare.repositoryId, resource.id),
        eq(contentRepositoryShare.canEdit, true)
      )
    )
}

/** Each user once, by name. */
function distinctByName(users: ResourceUser[]): ResourceUser[] {
  const byId = new Map<string, ResourceUser>()
  for (const each of users) byId.set(each.id, each)
  return [...byId.values()].toSorted((a, b) =>
    a.name.localeCompare(b.name, "es")
  )
}

/**
 * What a notice about `resource` may be stored against: the resource, and
 * for a server also the groups holding it, so a notice about a group shows
 * when one of its servers is used.
 */
export async function relatedResources(
  resource: NoticeResource
): Promise<RelatedResource[]> {
  const self: RelatedResource = { kind: resource.kind, id: resource.id }
  if (resource.kind !== "ssh_server") return [self]
  const groups = await db
    .select({ id: sshServerGroupMember.groupId })
    .from(sshServerGroupMember)
    .where(eq(sshServerGroupMember.serverId, resource.id))
  return [
    self,
    ...groups.map(
      (group): RelatedResource => ({
        kind: "ssh_group",
        id: group.id,
      })
    ),
  ]
}
