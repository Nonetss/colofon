import { db } from "@nonete/db"
import {
  contentRepository,
  contentRepositoryShare,
  type Member,
  mcpServer,
  mcpServerShare,
  member,
  openApi,
  openApiShare,
  organization,
  secret,
  secretShare,
  sshCredential,
  sshCredentialShare,
  sshServerGroup,
  sshServerGroupShare,
  user,
} from "@nonete/db/schema"
import { and, eq, ilike, inArray, notInArray, or, type SQL } from "drizzle-orm"
import type { z } from "zod"

import type { Context } from "#context"
import { errors } from "#errors"
import { paginate, sortedCursor } from "#shared/lists/pagination"
import { likePattern } from "#shared/lists/search"
import { cursorFor, sortedKeyset } from "#shared/lists/sorted-keyset"
import { ROLE_NAMES } from "#shared/organizations/rules"
import { toIso } from "#shared/procedures/dates"
import { assertFound } from "#shared/procedures/not-found"
import { type LiveTarget, liveNotifier } from "#v1/live/notifier/notifier"
import type { LiveTopic } from "#v1/live/output"
import type { myOrganizationInput } from "#v1/my-organization/input"
import type { myOrganizationOutput } from "#v1/my-organization/output"

// The organizations a signed-in user belongs to, as they run them from
// their profile. Every procedure acts only where the caller is a member;
// any other organization is NOT_FOUND, for admins too (they have the admin
// feature). Owners and admins add existing users at once and manage members;
// only owners change the organization itself, grant or revoke `owner` and
// remove an owner, and an organization always keeps one owner. A global admin
// adds members, with any role, to any organization they belong to.

const NOT_FOUND_MESSAGE = "Organización no encontrada"
const MEMBER_NOT_FOUND = "Miembro no encontrado"
const USER_NOT_FOUND = "Usuario no encontrado"
const FORBIDDEN_MESSAGE = "Tu rol en la organización no permite hacerlo"

export type OrganizationRole = (typeof ROLE_NAMES)[number]

type Summary = z.infer<typeof myOrganizationOutput.create>
type MemberItem = z.infer<typeof myOrganizationOutput.updateMemberRole>

type User = NonNullable<Context["user"]>

/** What a change to an organization itself or its roles touches. */
const ORGANIZATION_TOPICS: LiveTopic[] = ["organizations"]

/** A change of membership also changes what the members can use. */
const MEMBERSHIP_TOPICS: LiveTopic[] = [
  "organizations",
  "ssh",
  "apis",
  "secrets",
  "repositories",
  "mcp-servers",
]

function organizationTarget(id: string): LiveTarget {
  return { kind: "organization", id }
}

/**
 * The most powerful built-in role in a stored role, which may hold several
 * separated by commas; a custom role counts as `member`.
 */
export function roleOf(stored: string | null): OrganizationRole {
  if (stored === null) return "member"
  const held = stored.split(",").map((part) => part.trim())
  for (const name of ROLE_NAMES) {
    if (held.includes(name)) return name
  }
  return "member"
}

/** Whether `role` adds members, changes their roles and removes them. */
export function canManageMembers(role: OrganizationRole): boolean {
  return role === "owner" || role === "admin"
}

function callerOf(context: Context): User {
  if (context.user === null) throw errors.UNAUTHORIZED()
  return context.user
}

function forbidden() {
  return errors.FORBIDDEN({ message: FORBIDDEN_MESSAGE })
}

/** The caller's membership of `organizationId`; NOT_FOUND without one. */
async function membershipOf(
  organizationId: string,
  userId: string
): Promise<Member> {
  return assertFound(
    await db.query.member.findFirst({ where: { organizationId, userId } }),
    NOT_FOUND_MESSAGE
  )
}

function requireManager(own: Member) {
  if (!canManageMembers(roleOf(own.role))) throw forbidden()
}

function requireOwner(own: Member) {
  if (roleOf(own.role) !== "owner") throw forbidden()
}

/**
 * The roles `caller`, whose membership is `own`, may add someone with: every
 * one for an owner or a global admin, all but `owner` for an organization
 * admin, none for anyone else.
 */
function addableRoles(caller: User, own: Member): OrganizationRole[] {
  if (caller.role === "admin") return [...ROLE_NAMES]
  const role = roleOf(own.role)
  if (role === "owner") return [...ROLE_NAMES]
  if (role === "admin") return ["admin", "member"]
  return []
}

/** Name or email containing the term, ignoring case. */
function userSearch(search: string | undefined): SQL | undefined {
  if (search === undefined) return undefined
  const pattern = likePattern(search)
  return or(ilike(user.name, pattern), ilike(user.email, pattern))
}

/** CONFLICT when removing or demoting `target` would leave no owner. */
async function assertNotLastOwner(target: Member) {
  if (roleOf(target.role) !== "owner") return
  const members = await db.query.member.findMany({
    where: { organizationId: target.organizationId },
  })
  const owners = members.filter((row) => roleOf(row.role) === "owner")
  if (owners.length > 1) return
  throw errors.CONFLICT({
    message: "La organización necesita al menos un propietario",
  })
}

/** CONFLICT when another organization already has `slug`. */
async function assertSlugFree(slug: string, organizationId: string | null) {
  const taken = await db.query.organization.findFirst({ where: { slug } })
  if (taken === undefined || taken.id === organizationId) return
  throw errors.CONFLICT({
    message: "Ya existe una organización con ese slug",
  })
}

/** The shares of `userId`'s repositories with `organizationId`. */
function sharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(contentRepositoryShare.organizationId, organizationId),
    inArray(
      contentRepositoryShare.repositoryId,
      db
        .select({ id: contentRepository.id })
        .from(contentRepository)
        .where(eq(contentRepository.ownerId, userId))
    )
  )
}

/** The shares of `userId`'s secrets with `organizationId`. */
function secretSharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(secretShare.organizationId, organizationId),
    inArray(
      secretShare.secretId,
      db.select({ id: secret.id }).from(secret).where(eq(secret.userId, userId))
    )
  )
}

/** The shares of `userId`'s hosted MCP servers with `organizationId`. */
function mcpServerSharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(mcpServerShare.organizationId, organizationId),
    inArray(
      mcpServerShare.serverId,
      db
        .select({ id: mcpServer.id })
        .from(mcpServer)
        .where(eq(mcpServer.userId, userId))
    )
  )
}

/** The shares of `userId`'s SSH credentials with `organizationId`. */
function sshCredentialSharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(sshCredentialShare.organizationId, organizationId),
    inArray(
      sshCredentialShare.credentialId,
      db
        .select({ id: sshCredential.id })
        .from(sshCredential)
        .where(eq(sshCredential.userId, userId))
    )
  )
}

/** The shares of `userId`'s SSH server groups with `organizationId`. */
function sshGroupSharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(sshServerGroupShare.organizationId, organizationId),
    inArray(
      sshServerGroupShare.groupId,
      db
        .select({ id: sshServerGroup.id })
        .from(sshServerGroup)
        .where(eq(sshServerGroup.userId, userId))
    )
  )
}

/** The shares of `userId`'s APIs with `organizationId`. */
function openApiSharesOfOwnerIn(organizationId: string, userId: string) {
  return and(
    eq(openApiShare.organizationId, organizationId),
    inArray(
      openApiShare.apiId,
      db
        .select({ id: openApi.id })
        .from(openApi)
        .where(eq(openApi.userId, userId))
    )
  )
}

/**
 * Ends `target`'s membership along with the shares of their repositories,
 * secrets, hosted MCP servers, SSH credentials, SSH server groups and APIs
 * with that organization, which its members would no longer read or use anyway.
 */
async function removeMembership(target: Member) {
  await db.transaction(async (tx) => {
    await tx.delete(member).where(eq(member.id, target.id))
    await tx
      .delete(contentRepositoryShare)
      .where(sharesOfOwnerIn(target.organizationId, target.userId))
    await tx
      .delete(secretShare)
      .where(secretSharesOfOwnerIn(target.organizationId, target.userId))
    await tx
      .delete(mcpServerShare)
      .where(mcpServerSharesOfOwnerIn(target.organizationId, target.userId))
    await tx
      .delete(sshCredentialShare)
      .where(sshCredentialSharesOfOwnerIn(target.organizationId, target.userId))
    await tx
      .delete(sshServerGroupShare)
      .where(sshGroupSharesOfOwnerIn(target.organizationId, target.userId))
    await tx
      .delete(openApiShare)
      .where(openApiSharesOfOwnerIn(target.organizationId, target.userId))
  })
}

type MemberUser = { name: string; email: string; image: string | null }

function toMemberItem(
  row: Member,
  user: MemberUser,
  callerId: string
): MemberItem {
  return {
    id: row.id,
    userId: row.userId,
    name: user.name,
    email: user.email,
    image: user.image,
    role: roleOf(row.role),
    isCaller: row.userId === callerId,
    createdAt: toIso(row.createdAt),
  }
}

async function summaryOf(
  organizationId: string,
  role: OrganizationRole
): Promise<Summary> {
  const row = assertFound(
    await db.query.organization.findFirst({
      where: { id: organizationId },
      with: { members: true },
    }),
    NOT_FOUND_MESSAGE
  )
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    role,
    memberCount: row.members.length,
    createdAt: toIso(row.createdAt),
  }
}

function nextCandidatesCursor(
  hasMore: boolean,
  lastRow: { user: { id: string }; sortValue: string | null } | undefined
): string | null {
  if (!hasMore || !lastRow) return null
  return sortedCursor.encode({
    k: "name",
    o: "asc",
    p: lastRow.sortValue,
    t: [lastRow.user.id],
  })
}

export const myOrganizationHandler = {
  async list({
    context,
  }: {
    context: Context
  }): Promise<z.infer<typeof myOrganizationOutput.list>> {
    const userId = callerOf(context).id
    const rows = await db.query.member.findMany({
      where: { userId },
      with: { organization: { with: { members: true } } },
    })
    const answer: Summary[] = []
    for (const row of rows) {
      if (row.organization === null) continue
      answer.push({
        id: row.organization.id,
        name: row.organization.name,
        slug: row.organization.slug,
        role: roleOf(row.role),
        memberCount: row.organization.members.length,
        createdAt: toIso(row.organization.createdAt),
      })
    }
    return answer.toSorted((a, b) => a.name.localeCompare(b.name, "es"))
  },

  async get({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.get>
  }): Promise<z.infer<typeof myOrganizationOutput.get>> {
    const caller = callerOf(context)
    const callerId = caller.id
    const own = await membershipOf(input.id, callerId)
    const row = assertFound(
      await db.query.organization.findFirst({
        where: { id: input.id },
        with: { members: { with: { user: true } } },
      }),
      NOT_FOUND_MESSAGE
    )
    const role = roleOf(own.role)
    const members: MemberItem[] = []
    for (const each of row.members) {
      if (each.user !== null)
        members.push(toMemberItem(each, each.user, callerId))
    }
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      role,
      memberCount: row.members.length,
      createdAt: toIso(row.createdAt),
      members: members.toSorted((a, b) => a.name.localeCompare(b.name, "es")),
      addableRoles: addableRoles(caller, own),
    }
  },

  async create({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.create>
  }): Promise<z.infer<typeof myOrganizationOutput.create>> {
    const userId = callerOf(context).id
    await assertSlugFree(input.slug, null)
    const id = crypto.randomUUID()
    const now = new Date()
    // A concurrent create with the same slug loses on the unique index.
    await db.transaction(async (tx) => {
      await tx
        .insert(organization)
        .values({ id, name: input.name, slug: input.slug, createdAt: now })
      await tx.insert(member).values({
        id: crypto.randomUUID(),
        organizationId: id,
        userId,
        role: "owner",
        createdAt: now,
      })
    })
    liveNotifier().publish({ users: [userId], topics: ORGANIZATION_TOPICS })
    return {
      id,
      name: input.name,
      slug: input.slug,
      role: "owner",
      memberCount: 1,
      createdAt: toIso(now),
    }
  },

  async update({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.update>
  }): Promise<z.infer<typeof myOrganizationOutput.update>> {
    const own = await membershipOf(input.id, callerOf(context).id)
    requireOwner(own)
    if (input.slug !== undefined) await assertSlugFree(input.slug, input.id)
    if (input.name !== undefined || input.slug !== undefined) {
      await db
        .update(organization)
        .set({ name: input.name, slug: input.slug })
        .where(eq(organization.id, input.id))
      liveNotifier().publish({
        targets: [organizationTarget(input.id)],
        topics: ORGANIZATION_TOPICS,
      })
    }
    return summaryOf(input.id, "owner")
  },

  async delete({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.delete>
  }): Promise<z.infer<typeof myOrganizationOutput.delete>> {
    const callerId = callerOf(context).id
    const own = await membershipOf(input.id, callerId)
    requireOwner(own)
    const members = await liveNotifier().audience([
      organizationTarget(input.id),
    ])
    // Members, invitations and repository shares go with it (cascade).
    await db.delete(organization).where(eq(organization.id, input.id))
    liveNotifier().publish({
      users: new Set([...members, callerId]),
      topics: MEMBERSHIP_TOPICS,
    })
    return { id: input.id, success: true }
  },

  async leave({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.leave>
  }): Promise<z.infer<typeof myOrganizationOutput.leave>> {
    const own = await membershipOf(input.id, callerOf(context).id)
    await assertNotLastOwner(own)
    const members = await liveNotifier().audience([
      organizationTarget(input.id),
    ])
    await removeMembership(own)
    liveNotifier().publish({
      users: new Set([...members, own.userId]),
      topics: MEMBERSHIP_TOPICS,
    })
    return { id: input.id, success: true }
  },

  async listCandidates({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.listCandidates>
  }): Promise<z.infer<typeof myOrganizationOutput.listCandidates>> {
    const caller = callerOf(context)
    const own = await membershipOf(input.organizationId, caller.id)
    if (addableRoles(caller, own).length === 0) throw forbidden()
    const cursor = cursorFor(input.cursor, "name", "asc", 1)
    const keyset = sortedKeyset({
      primary: user.name,
      order: "asc",
      tiebreak: [user.id],
    })
    const members = db
      .select({ userId: member.userId })
      .from(member)
      .where(eq(member.organizationId, input.organizationId))
    const rows = await db
      .select({ user, sortValue: keyset.sortValue })
      .from(user)
      .where(
        and(
          notInArray(user.id, members),
          userSearch(input.search),
          keyset.after(cursor)
        )
      )
      .orderBy(...keyset.orderBy)
      .limit(input.limit + 1)
    const { page, hasMore, lastRow } = paginate(rows, input.limit)
    return {
      users: page.map(({ user: row }) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        image: row.image,
      })),
      nextCursor: nextCandidatesCursor(hasMore, lastRow),
    }
  },

  async addMember({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.addMember>
  }): Promise<z.infer<typeof myOrganizationOutput.addMember>> {
    const caller = callerOf(context)
    const own = await membershipOf(input.organizationId, caller.id)
    if (!addableRoles(caller, own).includes(input.role)) throw forbidden()
    const person = assertFound(
      await db.query.user.findFirst({ where: { id: input.userId } }),
      USER_NOT_FOUND
    )
    const already = await db.query.member.findFirst({
      where: { organizationId: input.organizationId, userId: person.id },
    })
    if (already !== undefined)
      throw errors.CONFLICT({
        message: "Esa persona ya es miembro de la organización",
      })
    const [row] = await db
      .insert(member)
      .values({
        id: crypto.randomUUID(),
        organizationId: input.organizationId,
        userId: person.id,
        role: input.role,
        createdAt: new Date(),
      })
      .returning()
    if (!row) throw errors.INTERNAL_SERVER_ERROR()
    // The new member hears of it too: it changes what they can use.
    liveNotifier().publish({
      users: [person.id],
      targets: [organizationTarget(input.organizationId)],
      topics: MEMBERSHIP_TOPICS,
    })
    return toMemberItem(row, person, caller.id)
  },

  async updateMemberRole({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.updateMemberRole>
  }): Promise<z.infer<typeof myOrganizationOutput.updateMemberRole>> {
    const target = assertFound(
      await db.query.member.findFirst({
        where: { id: input.memberId },
        with: { user: true },
      }),
      MEMBER_NOT_FOUND
    )
    if (target.user === null)
      throw errors.NOT_FOUND({ message: MEMBER_NOT_FOUND })
    const callerId = callerOf(context).id
    const own = await membershipOf(target.organizationId, callerId)
    requireManager(own)
    const current = roleOf(target.role)
    if (current === "owner" || input.role === "owner") requireOwner(own)
    if (input.role !== "owner") await assertNotLastOwner(target)
    await db
      .update(member)
      .set({ role: input.role })
      .where(eq(member.id, target.id))
    liveNotifier().publish({
      targets: [organizationTarget(target.organizationId)],
      topics: ORGANIZATION_TOPICS,
    })
    return toMemberItem({ ...target, role: input.role }, target.user, callerId)
  },

  async removeMember({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof myOrganizationInput.removeMember>
  }): Promise<z.infer<typeof myOrganizationOutput.removeMember>> {
    const target = assertFound(
      await db.query.member.findFirst({ where: { id: input.memberId } }),
      MEMBER_NOT_FOUND
    )
    const own = await membershipOf(target.organizationId, callerOf(context).id)
    requireManager(own)
    if (roleOf(target.role) === "owner") requireOwner(own)
    await assertNotLastOwner(target)
    const members = await liveNotifier().audience([
      organizationTarget(target.organizationId),
    ])
    await removeMembership(target)
    liveNotifier().publish({
      users: new Set([...members, target.userId]),
      topics: MEMBERSHIP_TOPICS,
    })
    return { id: target.id, success: true }
  },
}
