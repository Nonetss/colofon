import {
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { organization, user } from "#schema/auth"

/**
 * A local (stdio) MCP server an admin installed, which the MCP runner starts
 * for them and for the organizations it is shared with. `env` is stored as
 * written, tokens included: it is shown only to its owner and sent only to
 * the runner.
 */
export const mcpServer = pgTable(
  "mcp_server",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    command: text("command").notNull(),
    args: text("args").array().notNull(),
    env: jsonb("env").$type<Record<string, string>>().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("mcp_server_userId_name_idx").on(table.userId, table.name),
  ]
)

/**
 * An organization a hosted MCP server is shared with: its members' agents
 * use it, addressed `<organization slug>/<name>`, with the owner's
 * configuration, while the owner is still a member and an admin. Within one
 * organization the names of the servers shared with it are unique (checked
 * by the API, not here).
 */
export const mcpServerShare = pgTable(
  "mcp_server_share",
  {
    serverId: uuid("server_id")
      .notNull()
      .references(() => mcpServer.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.serverId, table.organizationId] }),
    index("mcp_server_share_organization_id_idx").on(table.organizationId),
  ]
)

export type McpServer = typeof mcpServer.$inferSelect
export type NewMcpServer = typeof mcpServer.$inferInsert
export type McpServerShare = typeof mcpServerShare.$inferSelect
export type NewMcpServerShare = typeof mcpServerShare.$inferInsert
