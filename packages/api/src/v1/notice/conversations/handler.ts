import { db } from "@nonete/db"
import { notice, noticeRecipient, organization, user } from "@nonete/db/schema"
import { and, asc, eq, gt, inArray } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import type { z } from "zod"
import type { Context } from "#context"
import {
  decodeKeysetCursor,
  encodeKeysetCursor,
} from "#shared/lists/pagination"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import { requireUserId } from "#shared/procedures/session"
import {
  groupThreads,
  pageThreads,
  type Thread,
} from "#v1/notice/conversations/threads"
import { cutoff, noticeFields } from "#v1/notice/handler"
import type { noticeInput } from "#v1/notice/input"
import type { ConversationMessage, noticeOutput } from "#v1/notice/output"

// The caller's notices of the history as conversations: a notice with the
// replies and withdrawals that refer back to it, as far as the caller sent
// or received them. Grouped in memory over the light rows of the history,
// then only the requested page is loaded in full.

type PageInput = z.infer<typeof noticeInput.listConversations>
type Output = z.infer<typeof noticeOutput.listConversations>
type Conversation = Output["conversations"][number]
type Recipient = ConversationMessage["recipients"][number]

const referredNotice = alias(notice, "notice_referred")

export const noticeConversationsHandler = {
  /**
   * The caller's conversations of the history, the most recently active
   * first. Reads only: a listed notice can still be taken.
   */
  async list({
    context,
    input,
  }: {
    context: Context
    input: PageInput
  }): Promise<Output> {
    const userId = requireUserId(context)
    const since = cutoff()
    const sent = await db
      .select({
        id: notice.id,
        refersToId: notice.refersToId,
        createdAt: notice.createdAt,
      })
      .from(notice)
      .where(and(eq(notice.senderId, userId), gt(notice.createdAt, since)))
    const received = await db
      .select({
        id: notice.id,
        refersToId: notice.refersToId,
        createdAt: notice.createdAt,
        takenAt: noticeRecipient.takenAt,
      })
      .from(noticeRecipient)
      .innerJoin(notice, eq(notice.id, noticeRecipient.noticeId))
      .where(
        and(eq(noticeRecipient.userId, userId), gt(notice.createdAt, since))
      )
    const { page, hasMore } = pageThreads(
      groupThreads([...sent, ...received]),
      decodeKeysetCursor(input.cursor),
      input.limit
    )
    if (page.length === 0) return { conversations: [], nextCursor: null }

    const ids = page.flatMap((thread) => thread.noticeIds)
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
      .where(inArray(notice.id, ids))
    const ownIds = rows
      .filter((row) => row.notice.senderId === userId)
      .map((row) => row.notice.id)
    const recipients = await recipientsOf(ownIds)
    const takenAt = new Map(received.map((row) => [row.id, row.takenAt]))

    const messages = new Map(
      rows.map((row): [string, ConversationMessage] => {
        const mine = row.notice.senderId === userId
        return [
          row.notice.id,
          {
            ...noticeFields(row.notice, row.organization, row.referredMessage),
            withdrawnAt: toIsoOrNull(row.notice.withdrawnAt),
            mine,
            sender: { name: row.senderName },
            takenAt: callerTakenAt(mine, takenAt.get(row.notice.id)),
            recipients: recipients.get(row.notice.id) ?? [],
          },
        ]
      })
    )
    const conversations: Conversation[] = []
    for (const thread of page) {
      const conversation = conversationOf(thread, messages)
      if (conversation !== null) conversations.push(conversation)
    }
    return {
      conversations,
      nextCursor: nextCursorOf(hasMore, page.at(-1)),
    }
  },
}

/** The recipients of the caller's own notices, by notice, by name. */
async function recipientsOf(
  noticeIds: string[]
): Promise<Map<string, Recipient[]>> {
  const byNotice = new Map<string, Recipient[]>()
  if (noticeIds.length === 0) return byNotice
  const rows = await db
    .select({
      noticeId: noticeRecipient.noticeId,
      takenAt: noticeRecipient.takenAt,
      name: user.name,
      email: user.email,
    })
    .from(noticeRecipient)
    .innerJoin(user, eq(user.id, noticeRecipient.userId))
    .where(inArray(noticeRecipient.noticeId, noticeIds))
    .orderBy(asc(user.name))
  for (const row of rows) {
    const recipient = {
      name: row.name,
      email: row.email,
      takenAt: toIsoOrNull(row.takenAt),
    }
    const list = byNotice.get(row.noticeId)
    if (list === undefined) {
      byNotice.set(row.noticeId, [recipient])
      continue
    }
    list.push(recipient)
  }
  return byNotice
}

/** When the caller's agents took a notice addressed to them; null for their own. */
function callerTakenAt(
  mine: boolean,
  takenAt: Date | null | undefined
): string | null {
  if (mine || takenAt === undefined) return null
  return toIsoOrNull(takenAt)
}

/** A page's conversation from its loaded messages; null if its first is gone. */
function conversationOf(
  thread: Thread,
  messages: ReadonlyMap<string, ConversationMessage>
): Conversation | null {
  const ordered: ConversationMessage[] = []
  for (const id of thread.noticeIds) {
    const message = messages.get(id)
    if (message !== undefined) ordered.push(message)
  }
  const [first] = ordered
  if (first === undefined) return null
  return {
    id: thread.rootId,
    organization: first.organization,
    resource: first.resource,
    wholeOrganization: first.wholeOrganization,
    lastActivityAt: toIso(thread.lastActivityAt),
    messages: ordered,
  }
}

function nextCursorOf(
  hasMore: boolean,
  last: Thread | undefined
): string | null {
  if (!hasMore || last === undefined) return null
  return encodeKeysetCursor(last.lastActivityAt, last.rootId)
}
