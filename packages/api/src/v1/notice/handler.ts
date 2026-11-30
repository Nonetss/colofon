import { db } from "@nonete/db"
import { withKeysetPagination } from "@nonete/db/keyset-pagination"
import {
  member,
  notice,
  noticeRecipient,
  organization,
  user,
} from "@nonete/db/schema"
import { and, asc, eq, gt, inArray, isNull, lt } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  paginate,
} from "#shared/lists/pagination"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { requireUserId } from "#shared/procedures/session"
import type { noticeInput } from "#v1/notice/input"
import type { noticeOutput } from "#v1/notice/output"

// Notices a user sends to members of one of their organizations. Recipients
// are fixed when it is sent; each one's agents can take it once, until it
// expires, and the history keeps it for 30 days.

/** How long a notice stays in the history (and in the database). */
export const NOTICE_HISTORY_DAYS = 30

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

type SendInput = z.infer<typeof noticeInput.send>
type PageInput = z.infer<typeof noticeInput.listSent>

type Membership = { id: string; slug: string; name: string }
type OrganizationMember = { id: string; name: string; email: string }

const recipientMembership = alias(member, "notice_recipient_member")
const senderMembership = alias(member, "notice_sender_member")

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
    const senderId = requireUserId(context)
    const memberships = await db
      .select({
        id: organization.id,
        slug: organization.slug,
        name: organization.name,
      })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, senderId))
      .orderBy(asc(organization.slug))
    const target = pickOrganization(memberships, input.organization)
    const members = await db
      .select({ id: user.id, name: user.name, email: user.email })
      .from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .where(eq(member.organizationId, target.id))
      .orderBy(asc(user.name))
    const wholeOrganization = isWholeOrganization(input.to)
    const recipients = resolveRecipients(members, input.to).filter(
      (recipient) => recipient.id !== senderId
    )
    if (recipients.length === 0) {
      throw errors.BAD_REQUEST({
        message: "El aviso no tiene destinatarios aparte de ti",
      })
    }
    const expiresAt = new Date(Date.now() + input.expiresInHours * HOUR_MS)
    const id = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(notice)
        .values({
          senderId,
          organizationId: target.id,
          message: input.message,
          wholeOrganization,
          expiresAt,
        })
        .returning({ id: notice.id })
      if (!created) throw errors.INTERNAL_SERVER_ERROR()
      await tx.insert(noticeRecipient).values(
        recipients.map((recipient) => ({
          noticeId: created.id,
          userId: recipient.id,
        }))
      )
      return created.id
    })
    return {
      id,
      organization: { slug: target.slug, name: target.name },
      wholeOrganization,
      recipients: recipients.map((recipient) => recipient.name),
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
    const userId = requireUserId(context)
    const now = new Date()
    const deliverable = db
      .select({ id: notice.id })
      .from(notice)
      .innerJoin(
        recipientMembership,
        and(
          eq(recipientMembership.organizationId, notice.organizationId),
          eq(recipientMembership.userId, userId)
        )
      )
      .innerJoin(
        senderMembership,
        and(
          eq(senderMembership.organizationId, notice.organizationId),
          eq(senderMembership.userId, notice.senderId)
        )
      )
      .where(gt(notice.expiresAt, now))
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
      })
      .from(notice)
      .innerJoin(organization, eq(organization.id, notice.organizationId))
      .innerJoin(user, eq(user.id, notice.senderId))
      .where(
        inArray(
          notice.id,
          taken.map((row) => row.noticeId)
        )
      )
      .orderBy(asc(notice.createdAt), asc(notice.id))
    return {
      notices: rows.map((row) => ({
        ...noticeFields(row.notice, row.organization),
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
        })
        .from(notice)
        .innerJoin(organization, eq(organization.id, notice.organizationId))
        .$dynamic(),
      {
        orderColumns: [notice.createdAt, notice.id],
        cursor: decodeKeysetCursor(input.cursor),
        filters: [eq(notice.senderId, userId), gt(notice.createdAt, cutoff())],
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
        ...noticeFields(row.notice, row.organization),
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
        })
        .from(noticeRecipient)
        .innerJoin(notice, eq(notice.id, noticeRecipient.noticeId))
        .innerJoin(organization, eq(organization.id, notice.organizationId))
        .innerJoin(user, eq(user.id, notice.senderId))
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
        ...noticeFields(row.notice, row.organization),
        sender: { name: row.senderName },
        takenAt: toIsoOrNull(row.takenAt),
      })),
      nextCursor: nextCursorOf(hasMore, lastRow),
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

function noticeFields(
  row: typeof notice.$inferSelect,
  noticeOrganization: { slug: string; name: string }
) {
  return {
    id: row.id,
    organization: noticeOrganization,
    wholeOrganization: row.wholeOrganization,
    message: row.message,
    createdAt: toIso(row.createdAt),
    expiresAt: toIso(row.expiresAt),
  }
}

function cutoff(): Date {
  return new Date(Date.now() - NOTICE_HISTORY_DAYS * DAY_MS)
}

function nextCursorOf(
  hasMore: boolean,
  lastRow: { notice: { createdAt: Date; id: string } } | undefined
): string | null {
  if (!hasMore || !lastRow) return null
  return encodeKeysetCursor(lastRow.notice.createdAt, lastRow.notice.id)
}
