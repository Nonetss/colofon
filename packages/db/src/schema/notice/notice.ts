import { sql } from "drizzle-orm"
import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { organization, user } from "#schema/auth"

/**
 * A short text a user sends to members of one of their organizations, which
 * reaches each recipient's agent once (`notice_recipient.taken_at`). Agents
 * can take it until `expiresAt`; the row stays for the history until it is
 * 30 days old, when the daily purge deletes it.
 */
export const notice = pgTable(
  "notice",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    // Sent to every member but the sender, rather than to named members.
    wholeOrganization: boolean("whole_organization").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("notice_senderId_createdAt_id_idx").on(
      table.senderId,
      table.createdAt.desc(),
      table.id.desc()
    ),
    index("notice_createdAt_idx").on(table.createdAt),
  ]
)

/**
 * One recipient of a notice, fixed when it is sent. `takenAt` is set by the
 * first of the recipient's agents that takes it; later takes skip it.
 */
export const noticeRecipient = pgTable(
  "notice_recipient",
  {
    noticeId: uuid("notice_id")
      .notNull()
      .references(() => notice.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    takenAt: timestamp("taken_at"),
  },
  (table) => [
    primaryKey({ columns: [table.noticeId, table.userId] }),
    index("notice_recipient_userId_idx").on(table.userId),
    index("notice_recipient_userId_untaken_idx")
      .on(table.userId)
      .where(sql`${table.takenAt} is null`),
  ]
)

export type Notice = typeof notice.$inferSelect
export type NewNotice = typeof notice.$inferInsert
export type NoticeRecipient = typeof noticeRecipient.$inferSelect
export type NewNoticeRecipient = typeof noticeRecipient.$inferInsert
