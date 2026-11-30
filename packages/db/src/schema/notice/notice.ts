import { sql } from "drizzle-orm"
import {
  type AnyPgColumn,
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core"

import { organization, user } from "#schema/auth"

/** What a notice is: see `notice.kind`. */
export type NoticeKind = "notice" | "reply" | "withdrawal"

/** What a notice may be about: see `notice.resourceKind`. */
export type NoticeResourceKind =
  | "ssh_server"
  | "ssh_group"
  | "api"
  | "repository"

/** How serious a notice is: see `notice.level`. */
export type NoticeLevel = "info" | "warning" | "urgent"

/**
 * A short text a user sends to members of one of their organizations, which
 * reaches each recipient's agent once (`notice_recipient.taken_at`); replies
 * and withdrawals are notices too, pointing at the one they refer to. Agents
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
    // Null for a notice about a resource, whose audience spans every
    // organization the resource is shared with.
    organizationId: text("organization_id").references(() => organization.id, {
      onDelete: "cascade",
    }),
    message: text("message").notNull(),
    // Sent to every member but the sender, rather than to named members.
    wholeOrganization: boolean("whole_organization").notNull(),
    // "notice" | "reply" | "withdrawal". A reply answers `refersToId` and
    // goes to its sender; a withdrawal tells the recipients who had taken
    // `refersToId` that it no longer holds, its message being the reason.
    kind: text("kind").$type<NoticeKind>().default("notice").notNull(),
    // The notice a reply answers or a withdrawal withdraws; null once the
    // purge deletes it.
    refersToId: uuid("refers_to_id").references((): AnyPgColumn => notice.id, {
      onDelete: "set null",
    }),
    // Set when the sender withdraws it: no one takes it from then on.
    withdrawnAt: timestamp("withdrawn_at"),
    // The resource it is about, if any: an SSH server or group, an API or a
    // repository, by id (no foreign key: four tables) and by its own name,
    // for display. While in force it shows with the tools that use it.
    resourceKind: text("resource_kind").$type<NoticeResourceKind>(),
    resourceId: uuid("resource_id"),
    resourceName: text("resource_name"),
    level: text("level").$type<NoticeLevel>().default("info").notNull(),
    // The window of what it announces (a maintenance from 18:00 to 19:00);
    // its end is also its expiry.
    startsAt: timestamp("starts_at"),
    endsAt: timestamp("ends_at"),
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
    index("notice_resource_idx").on(table.resourceKind, table.resourceId),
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
