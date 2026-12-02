import { db } from "@nonete/db"
import { withKeysetPagination } from "@nonete/db/keyset-pagination"
import {
  member,
  type NoticeLevel,
  notice,
  noticeRecipient,
  organization,
  user,
} from "@nonete/db/schema"
import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
} from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { inViewerOrganizations } from "#shared/api-keys/membership"
import {
  reachesOrganization,
  type Viewer,
  viewerOf,
} from "#shared/api-keys/request"
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  paginate,
} from "#shared/lists/pagination"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { requireUserId } from "#shared/procedures/session"
import { liveNotifier } from "#v1/live/notifier/notifier"
import type { noticeInput } from "#v1/notice/input"
import type { noticeOutput } from "#v1/notice/output"
import {
  type NoticeResource,
  relatedResources,
  resolveNoticeResource,
  resourceAudience,
} from "#v1/notice/resource"
import { noticeTiming } from "#v1/notice/timing"

// Notices a user sends to members of one of their organizations, or to
// everyone who can use a resource (an SSH server or group, an API, a
// repository). Recipients are fixed when it is sent; each one's agents can
// take it once, until it expires or its sender withdraws it, and the history
// keeps it for 30 days. Replies and withdrawals are notices too, delivered
// the same way. A notice about a resource also shows, while in force, with
// the tools that use it (`about`).

/** How long a notice stays in the history (and in the database). */
export const NOTICE_HISTORY_DAYS = 30

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

type SendInput = z.infer<typeof noticeInput.send>
type WithdrawInput = z.infer<typeof noticeInput.withdraw>
type ReplyInput = z.infer<typeof noticeInput.reply>
type PageInput = z.infer<typeof noticeInput.listSent>
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

type AboutInput = z.infer<typeof noticeInput.about>

type Membership = { id: string; slug: string; name: string }
type OrganizationMember = { id: string; name: string; email: string }

/** Who a notice is sent among: an organization's members, or a resource's users. */
type SendTarget =
  | { organization: Membership; resource: null; roster: OrganizationMember[] }
  | {
      organization: null
      resource: NoticeResource
      roster: OrganizationMember[]
    }

/** How each kind of resource is named in Spanish messages. */
const RESOURCE_LABELS = {
  ssh_server: "el servidor",
  ssh_group: "el grupo de servidores",
  api: "la API",
  repository: "el repositorio",
} satisfies Record<NoticeResource["kind"], string>

/** The order `about` lists notices in: most urgent first. */
const LEVEL_RANK = { urgent: 0, warning: 1, info: 2 } satisfies Record<
  NoticeLevel,
  number
>

const recipientMembership = alias(member, "notice_recipient_member")
const senderMembership = alias(member, "notice_sender_member")
const referredNotice = alias(notice, "notice_referred")

/** How long a withdrawal can reach those who had received the notice. */
const WITHDRAWAL_HOURS = 24

export const noticeHandler = {
  /**
   * Stores a notice for the organization's members the input names, or for
   * all of them, the sender left out either way.
   */
  async send({
    context,
    input,
  }: {
    context: Context
    input: SendInput
  }): Promise<z.infer<typeof noticeOutput.send>> {
    const viewer = viewerOf(context)
    const senderId = viewer.userId
    const timing = noticeTiming(input, new Date())
    const target = await sendTarget(viewer, input)
    const wholeOrganization = isWholeOrganization(input.to)
    const recipients = withSender(
      resolveRecipients(target.roster, input.to).filter(
        (recipient) => recipient.id !== senderId
      ),
      input.includeSelf,
      target.roster,
      senderId
    )
    if (recipients.length === 0) {
      throw errors.BAD_REQUEST({
        message: "El aviso no tiene destinatarios aparte de ti",
      })
    }
    const summary = {
      organization: organizationOutput(target.organization),
      resource: resourceOutput(target.resource),
      wholeOrganization,
      recipients: recipients.map((recipient) => recipient.name),
      expiresAt: toIso(timing.expiresAt),
    }
    if (input.dryRun) return { id: null, dryRun: true, ...summary }
    const id = await db.transaction((tx) =>
      insertNotice(
        tx,
        {
          senderId,
          ...placementOf(target),
          message: input.message,
          wholeOrganization,
          level: input.level,
          ...timing,
        },
        recipients.map((recipient) => recipient.id)
      )
    )
    liveNotifier().publish({
      users: new Set([
        senderId,
        ...recipients.map((recipient) => recipient.id),
      ]),
      topics: ["notices"],
    })
    return { id, dryRun: false, ...summary }
  },

  /**
   * Withdraws one of the caller's notices: no one takes it from now on, and
   * the recipients who had taken it get a withdrawal carrying the reason.
   */
  async withdraw({
    context,
    input,
  }: {
    context: Context
    input: WithdrawInput
  }): Promise<z.infer<typeof noticeOutput.withdraw>> {
    const senderId = requireUserId(context)
    const [target] = await db
      .select({
        id: notice.id,
        kind: notice.kind,
        organizationId: notice.organizationId,
        resourceKind: notice.resourceKind,
        resourceId: notice.resourceId,
        resourceName: notice.resourceName,
        withdrawnAt: notice.withdrawnAt,
      })
      .from(notice)
      .where(and(eq(notice.id, input.id), eq(notice.senderId, senderId)))
      .limit(1)
    if (!target) throw errors.NOT_FOUND({ message: "Aviso no encontrado" })
    if (target.kind === "withdrawal") {
      throw errors.CONFLICT({ message: "Una retirada no se puede retirar" })
    }
    if (target.withdrawnAt !== null) {
      throw errors.CONFLICT({ message: "Ya retiraste este aviso" })
    }
    const now = new Date()
    const recipients = await db.transaction(async (tx) => {
      const withdrawn = await tx
        .update(notice)
        .set({ withdrawnAt: now })
        .where(and(eq(notice.id, target.id), isNull(notice.withdrawnAt)))
        .returning({ id: notice.id })
      if (withdrawn.length === 0) {
        throw errors.CONFLICT({ message: "Ya retiraste este aviso" })
      }
      const rows = await tx
        .select({
          id: user.id,
          name: user.name,
          takenAt: noticeRecipient.takenAt,
        })
        .from(noticeRecipient)
        .innerJoin(user, eq(user.id, noticeRecipient.userId))
        .where(eq(noticeRecipient.noticeId, target.id))
        .orderBy(asc(user.name))
      const informed = rows.filter((row) => row.takenAt !== null)
      if (informed.length > 0) {
        await insertNotice(
          tx,
          {
            senderId,
            organizationId: target.organizationId,
            resourceKind: target.resourceKind,
            resourceId: target.resourceId,
            resourceName: target.resourceName,
            message: withdrawalReason(input.message),
            wholeOrganization: false,
            kind: "withdrawal",
            refersToId: target.id,
            expiresAt: new Date(now.getTime() + WITHDRAWAL_HOURS * HOUR_MS),
          },
          informed.map((row) => row.id)
        )
      }
      return rows
    })
    liveNotifier().publish({
      users: new Set([senderId, ...recipients.map((row) => row.id)]),
      topics: ["notices"],
    })
    return {
      id: target.id,
      withdrawnAt: toIso(now),
      informed: recipients
        .filter((row) => row.takenAt !== null)
        .map((row) => row.name),
      stopped: recipients
        .filter((row) => row.takenAt === null)
        .map((row) => row.name),
    }
  },

  /**
   * Replies to a notice addressed to the caller: a notice to its sender
   * alone, in the same organization, pointing at it.
   */
  async reply({
    context,
    input,
  }: {
    context: Context
    input: ReplyInput
  }): Promise<z.infer<typeof noticeOutput.reply>> {
    const viewer = viewerOf(context)
    const { userId } = viewer
    const [target] = await db
      .select({
        id: notice.id,
        kind: notice.kind,
        senderId: notice.senderId,
        senderName: user.name,
        organizationId: notice.organizationId,
        organization: { slug: organization.slug, name: organization.name },
        resourceKind: notice.resourceKind,
        resourceId: notice.resourceId,
        resourceName: notice.resourceName,
        recipientMembershipId: recipientMembership.id,
        senderMembershipId: senderMembership.id,
      })
      .from(notice)
      .innerJoin(
        noticeRecipient,
        and(
          eq(noticeRecipient.noticeId, notice.id),
          eq(noticeRecipient.userId, userId)
        )
      )
      .leftJoin(
        recipientMembership,
        and(
          eq(recipientMembership.organizationId, notice.organizationId),
          eq(recipientMembership.userId, userId)
        )
      )
      .leftJoin(organization, eq(organization.id, notice.organizationId))
      .innerJoin(user, eq(user.id, notice.senderId))
      .leftJoin(
        senderMembership,
        and(
          eq(senderMembership.organizationId, notice.organizationId),
          eq(senderMembership.userId, notice.senderId)
        )
      )
      .where(eq(notice.id, input.id))
      .limit(1)
    if (!target) throw errors.NOT_FOUND({ message: "Aviso no encontrado" })
    const inOrganization = target.organizationId !== null
    if (
      inOrganization &&
      (target.recipientMembershipId === null ||
        !reachesOrganization(viewer, target.organizationId ?? ""))
    ) {
      throw errors.NOT_FOUND({ message: "Aviso no encontrado" })
    }
    if (target.kind === "withdrawal") {
      throw errors.CONFLICT({
        message: "No se puede responder a la retirada de un aviso",
      })
    }
    if (inOrganization && target.senderMembershipId === null) {
      throw errors.CONFLICT({
        message: `${target.senderName} ya no pertenece a la organización`,
      })
    }
    const expiresAt = new Date(Date.now() + input.expiresInHours * HOUR_MS)
    const id = await db.transaction((tx) =>
      insertNotice(
        tx,
        {
          senderId: userId,
          organizationId: target.organizationId,
          resourceKind: target.resourceKind,
          resourceId: target.resourceId,
          resourceName: target.resourceName,
          message: input.message,
          wholeOrganization: false,
          kind: "reply",
          refersToId: target.id,
          expiresAt,
        },
        [target.senderId]
      )
    )
    liveNotifier().publish({
      users: new Set([userId, target.senderId]),
      topics: ["notices"],
    })
    return {
      id,
      organization: target.organization,
      resource: resourceOf(target),
      recipient: target.senderName,
      expiresAt: toIso(expiresAt),
    }
  },

  /**
   * Takes the caller's pending notices: marks them received and returns
   * them, oldest first. One conditional update, so two agents of the same
   * user taking at once never both get the same notice.
   */
  async take({
    context,
  }: {
    context: Context
  }): Promise<z.infer<typeof noticeOutput.take>> {
    const viewer = viewerOf(context)
    const { userId } = viewer
    const now = new Date()
    // A notice about a resource belongs to no organization: its recipients
    // were fixed by their access when it was sent. One in an organization
    // the request's key doesn't reach stays pending for another.
    const deliverable = db
      .select({ id: notice.id })
      .from(notice)
      .leftJoin(
        recipientMembership,
        and(
          eq(recipientMembership.organizationId, notice.organizationId),
          eq(recipientMembership.userId, userId)
        )
      )
      .leftJoin(
        senderMembership,
        and(
          eq(senderMembership.organizationId, notice.organizationId),
          eq(senderMembership.userId, notice.senderId)
        )
      )
      .where(
        and(
          gt(notice.expiresAt, now),
          isNull(notice.withdrawnAt),
          or(
            isNull(notice.organizationId),
            and(
              isNotNull(recipientMembership.id),
              isNotNull(senderMembership.id),
              inViewerOrganizations(viewer, notice.organizationId)
            )
          )
        )
      )
    const taken = await db
      .update(noticeRecipient)
      .set({ takenAt: now })
      .where(
        and(
          eq(noticeRecipient.userId, userId),
          isNull(noticeRecipient.takenAt),
          inArray(noticeRecipient.noticeId, deliverable)
        )
      )
      .returning({ noticeId: noticeRecipient.noticeId })
    if (taken.length === 0) return { notices: [] }
    const rows = await db
      .select({
        notice,
        organization: { slug: organization.slug, name: organization.name },
        senderName: user.name,
        referredMessage: referredNotice.message,
      })
      .from(notice)
      .leftJoin(organization, eq(organization.id, notice.organizationId))
      .innerJoin(user, eq(user.id, notice.senderId))
      .leftJoin(referredNotice, eq(referredNotice.id, notice.refersToId))
      .where(
        inArray(
          notice.id,
          taken.map((row) => row.noticeId)
        )
      )
      .orderBy(asc(notice.createdAt), asc(notice.id))
    // Each sender's sent list shows when it was received.
    liveNotifier().publish({
      users: new Set([userId, ...rows.map((row) => row.notice.senderId)]),
      topics: ["notices"],
    })
    return {
      notices: rows.map((row) => ({
        ...noticeFields(row.notice, row.organization, row.referredMessage),
        sender: { name: row.senderName },
      })),
    }
  },

  /**
   * The caller's sent notices of the history, newest first, each with its
   * recipients and when they received it. Reads only.
   */
  async listSent({
    context,
    input,
  }: {
    context: Context
    input: PageInput
  }): Promise<z.infer<typeof noticeOutput.listSent>> {
    const userId = requireUserId(context)
    const rows = await withKeysetPagination(
      db
        .select({
          notice,
          organization: { slug: organization.slug, name: organization.name },
          referredMessage: referredNotice.message,
        })
        .from(notice)
        .leftJoin(organization, eq(organization.id, notice.organizationId))
        .leftJoin(referredNotice, eq(referredNotice.id, notice.refersToId))
        .$dynamic(),
      {
        orderColumns: [notice.createdAt, notice.id],
        cursor: decodeKeysetCursor(input.cursor),
        filters: [
          eq(notice.senderId, userId),
          ne(notice.kind, "withdrawal"),
          gt(notice.createdAt, cutoff()),
        ],
        limit: input.limit + 1,
      }
    )
    const { page, hasMore, lastRow } = paginate(rows, input.limit)
    if (page.length === 0) return { notices: [], nextCursor: null }
    const recipients = await db
      .select({
        noticeId: noticeRecipient.noticeId,
        takenAt: noticeRecipient.takenAt,
        name: user.name,
        email: user.email,
      })
      .from(noticeRecipient)
      .innerJoin(user, eq(user.id, noticeRecipient.userId))
      .where(
        inArray(
          noticeRecipient.noticeId,
          page.map((row) => row.notice.id)
        )
      )
      .orderBy(asc(user.name))
    return {
      notices: page.map((row) => ({
        ...noticeFields(row.notice, row.organization, row.referredMessage),
        withdrawnAt: toIsoOrNull(row.notice.withdrawnAt),
        recipients: recipients
          .filter((recipient) => recipient.noticeId === row.notice.id)
          .map((recipient) => ({
            name: recipient.name,
            email: recipient.email,
            takenAt: toIsoOrNull(recipient.takenAt),
          })),
      })),
      nextCursor: nextCursorOf(hasMore, lastRow),
    }
  },

  /**
   * The notices of the history addressed to the caller, newest first, with
   * when they received each. Reads only: a listed notice can still be taken.
   */
  async listReceived({
    context,
    input,
  }: {
    context: Context
    input: PageInput
  }): Promise<z.infer<typeof noticeOutput.listReceived>> {
    const userId = requireUserId(context)
    const rows = await withKeysetPagination(
      db
        .select({
          notice,
          organization: { slug: organization.slug, name: organization.name },
          senderName: user.name,
          takenAt: noticeRecipient.takenAt,
          referredMessage: referredNotice.message,
        })
        .from(noticeRecipient)
        .innerJoin(notice, eq(notice.id, noticeRecipient.noticeId))
        .leftJoin(organization, eq(organization.id, notice.organizationId))
        .innerJoin(user, eq(user.id, notice.senderId))
        .leftJoin(referredNotice, eq(referredNotice.id, notice.refersToId))
        .$dynamic(),
      {
        orderColumns: [notice.createdAt, notice.id],
        cursor: decodeKeysetCursor(input.cursor),
        filters: [
          eq(noticeRecipient.userId, userId),
          gt(notice.createdAt, cutoff()),
        ],
        limit: input.limit + 1,
      }
    )
    const { page, hasMore, lastRow } = paginate(rows, input.limit)
    return {
      notices: page.map((row) => ({
        ...noticeFields(row.notice, row.organization, row.referredMessage),
        withdrawnAt: toIsoOrNull(row.notice.withdrawnAt),
        sender: { name: row.senderName },
        takenAt: toIsoOrNull(row.takenAt),
      })),
      nextCursor: nextCursorOf(hasMore, lastRow),
    }
  },

  /**
   * The notices in force about the resource the caller names, as their
   * agent sees it, sent by others, most urgent first: what `ssh`,
   * `api_call` and `commit_files` show with their result. Reads only; none
   * for a resource the caller can't use.
   */
  async about({
    context,
    input,
  }: {
    context: Context
    input: AboutInput
  }): Promise<z.infer<typeof noticeOutput.about>> {
    const viewer = viewerOf(context)
    const { userId } = viewer
    const resource = await resolveNoticeResource(viewer, input)
    if (resource === null) return { notices: [] }
    const related = await relatedResources(resource)
    const rows = await db
      .select({ notice, senderName: user.name })
      .from(notice)
      .innerJoin(user, eq(user.id, notice.senderId))
      .where(
        and(
          eq(notice.kind, "notice"),
          isNull(notice.withdrawnAt),
          gt(notice.expiresAt, new Date()),
          ne(notice.senderId, userId),
          or(
            ...related.map((each) =>
              and(
                eq(notice.resourceKind, each.kind),
                eq(notice.resourceId, each.id)
              )
            )
          )
        )
      )
      .orderBy(asc(notice.createdAt), asc(notice.id))
    const notices: z.infer<typeof noticeOutput.about>["notices"] = []
    for (const row of rows) {
      const about = resourceOf(row.notice)
      if (about === null) continue
      notices.push({
        id: row.notice.id,
        resource: about,
        sender: { name: row.senderName },
        ...timingFields(row.notice),
        message: row.notice.message,
        createdAt: toIso(row.notice.createdAt),
        expiresAt: toIso(row.notice.expiresAt),
      })
    }
    return {
      notices: notices.toSorted(
        (a, b) => LEVEL_RANK[a.level] - LEVEL_RANK[b.level]
      ),
    }
  },

  /** Deletes the notices older than the history, with their recipients. */
  async purge(): Promise<z.infer<typeof noticeOutput.purge>> {
    const rows = await db
      .delete(notice)
      .where(lt(notice.createdAt, cutoff()))
      .returning({ id: notice.id })
    return { deleted: rows.length }
  },
}

/**
 * The organization a notice goes to: the one `slug` names among the
 * sender's, or their only one when `slug` is omitted.
 */
function pickOrganization(
  memberships: Membership[],
  slug: string | undefined
): Membership {
  if (memberships.length === 0) {
    throw errors.NOT_FOUND({ message: "No perteneces a ninguna organización" })
  }
  if (slug === undefined) {
    const [only] = memberships
    if (only && memberships.length === 1) return only
    throw errors.BAD_REQUEST({
      message: `Indica la organización: ${slugList(memberships)}`,
    })
  }
  const found = memberships.find((membership) => membership.slug === slug)
  if (found) return found
  throw errors.NOT_FOUND({
    message: `No perteneces a la organización ${slug}. Las tuyas: ${slugList(memberships)}`,
  })
}

function slugList(memberships: Membership[]): string {
  return memberships.map((membership) => membership.slug).join(", ")
}

function isWholeOrganization(to: string[] | undefined): boolean {
  return to === undefined || to.length === 0
}

/**
 * The members `to` names, once each, matching each entry against their
 * emails first and then their names, ignoring case; every member when `to`
 * is empty. `BAD_REQUEST` listing the members when an entry matches none or
 * several.
 */
function resolveRecipients(
  members: OrganizationMember[],
  to: string[] | undefined
): OrganizationMember[] {
  if (to === undefined || to.length === 0) return members
  const found = new Map<string, OrganizationMember>()
  const problems: string[] = []
  for (const entry of to) {
    const matches = membersNamed(members, entry)
    const [match] = matches
    if (match && matches.length === 1) {
      found.set(match.id, match)
      continue
    }
    if (matches.length === 0) {
      problems.push(`«${entry}» no es miembro`)
      continue
    }
    problems.push(`«${entry}» coincide con varios miembros`)
  }
  if (problems.length > 0) {
    const roster = members
      .map((candidate) => `${candidate.name} <${candidate.email}>`)
      .join(", ")
    throw errors.BAD_REQUEST({
      message: `${problems.join("; ")}. Miembros: ${roster}`,
    })
  }
  return [...found.values()]
}

function membersNamed(
  members: OrganizationMember[],
  entry: string
): OrganizationMember[] {
  const wanted = entry.toLowerCase()
  const byEmail = members.filter(
    (candidate) => candidate.email.toLowerCase() === wanted
  )
  if (byEmail.length > 0) return byEmail
  return members.filter((candidate) => candidate.name.toLowerCase() === wanted)
}

/** Stores a notice and its recipients, returning its id. */
async function insertNotice(
  tx: Tx,
  values: typeof notice.$inferInsert,
  recipientIds: string[]
): Promise<string> {
  const [created] = await tx
    .insert(notice)
    .values(values)
    .returning({ id: notice.id })
  if (!created) throw errors.INTERNAL_SERVER_ERROR()
  await tx
    .insert(noticeRecipient)
    .values(recipientIds.map((userId) => ({ noticeId: created.id, userId })))
  return created.id
}

/** A withdrawal's message: the reason given, or none. */
function withdrawalReason(message: string | undefined): string {
  if (message === undefined) return ""
  return message
}

/**
 * Who a notice is sent among: the members of the organization the sender
 * picks, or everyone who can use the resource they name.
 */
async function sendTarget(
  viewer: Viewer,
  input: SendInput
): Promise<SendTarget> {
  const senderId = viewer.userId
  if (input.resource !== undefined) {
    if (input.organization !== undefined) {
      throw errors.BAD_REQUEST({
        message:
          "Un aviso sobre un recurso llega a todos los que pueden usarlo: no indiques organización",
      })
    }
    const resource = await resolveNoticeResource(viewer, input.resource)
    if (resource === null) {
      throw errors.NOT_FOUND({
        message: `No puedes usar ${RESOURCE_LABELS[input.resource.kind]} ${input.resource.name}`,
      })
    }
    const roster = await resourceAudience(resource)
    return { organization: null, resource, roster }
  }
  const memberships = await db
    .select({
      id: organization.id,
      slug: organization.slug,
      name: organization.name,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(
      and(
        eq(member.userId, senderId),
        inViewerOrganizations(viewer, member.organizationId)
      )
    )
    .orderBy(asc(organization.slug))
  const picked = pickOrganization(memberships, input.organization)
  const roster = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(eq(member.organizationId, picked.id))
    .orderBy(asc(user.name))
  return { organization: picked, resource: null, roster }
}

/**
 * The recipients, plus the sender when they asked to include themselves (to
 * see how a notice arrives), taken from the roster they belong to.
 */
function withSender(
  recipients: OrganizationMember[],
  includeSelf: boolean,
  roster: OrganizationMember[],
  senderId: string
): OrganizationMember[] {
  if (!includeSelf) return recipients
  const sender = roster.find((candidate) => candidate.id === senderId)
  if (sender === undefined) return recipients
  return [...recipients, sender]
}

/** The columns that place a notice in its organization or on its resource. */
function placementOf(target: SendTarget) {
  if (target.resource !== null) {
    return {
      organizationId: null,
      resourceKind: target.resource.kind,
      resourceId: target.resource.id,
      resourceName: target.resource.name,
    }
  }
  return { organizationId: target.organization.id }
}

function organizationOutput(
  target: Membership | null
): { slug: string; name: string } | null {
  if (target === null) return null
  return { slug: target.slug, name: target.name }
}

function resourceOutput(
  resource: NoticeResource | null
): { kind: NoticeResource["kind"]; name: string } | null {
  if (resource === null) return null
  return { kind: resource.kind, name: resource.name }
}

/** The resource a stored notice is about, if any. */
function resourceOf(row: {
  resourceKind: NoticeResource["kind"] | null
  resourceName: string | null
}): { kind: NoticeResource["kind"]; name: string } | null {
  if (row.resourceKind === null || row.resourceName === null) return null
  return { kind: row.resourceKind, name: row.resourceName }
}

function timingFields(row: typeof notice.$inferSelect) {
  return {
    level: row.level,
    startsAt: toIsoOrNull(row.startsAt),
    endsAt: toIsoOrNull(row.endsAt),
  }
}

/** The fields every listed notice shares, from its row. */
export function noticeFields(
  row: typeof notice.$inferSelect,
  noticeOrganization: { slug: string; name: string } | null,
  referredMessage: string | null
) {
  return {
    id: row.id,
    kind: row.kind,
    refersTo: referredOf(referredMessage),
    organization: noticeOrganization,
    resource: resourceOf(row),
    ...timingFields(row),
    wholeOrganization: row.wholeOrganization,
    message: row.message,
    createdAt: toIso(row.createdAt),
    expiresAt: toIso(row.expiresAt),
  }
}

/** The notice a reply or withdrawal refers to, while it is in the history. */
function referredOf(message: string | null): { message: string } | null {
  if (message === null) return null
  return { message }
}

/** The oldest creation time the history keeps. */
export function cutoff(): Date {
  return new Date(Date.now() - NOTICE_HISTORY_DAYS * DAY_MS)
}

function nextCursorOf(
  hasMore: boolean,
  lastRow: { notice: { createdAt: Date; id: string } } | undefined
): string | null {
  if (!hasMore || !lastRow) return null
  return encodeKeysetCursor(lastRow.notice.createdAt, lastRow.notice.id)
}
