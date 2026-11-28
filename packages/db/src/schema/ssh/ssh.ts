import {
  boolean,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { organization, user } from "#schema/auth"

/**
 * A user's login for SSH servers: a username plus a password or a private
 * key (with its passphrase). The password, key and passphrase are encrypted
 * together into `ciphertext` (AES-256-GCM under `SECRETS_ENCRYPTION_KEY`,
 * bound to the row's id and owner) and never leave the backend; only an SSH
 * connection decrypts them.
 */
export const sshCredential = pgTable(
  "ssh_credential",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    username: text("username").notNull(),
    // "password" | "key".
    kind: text("kind").notNull(),
    // SHA-256 fingerprint of a key credential's public key.
    publicKeyFingerprint: text("public_key_fingerprint"),
    hasPassphrase: boolean("has_passphrase").default(false).notNull(),
    // Base64 of iv ‖ ciphertext ‖ tag.
    ciphertext: text("ciphertext").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("ssh_credential_userId_name_idx").on(table.userId, table.name),
  ]
)

/**
 * An organization an SSH credential is shared with: its members can pick it
 * for their own servers, without reading it, while its owner still belongs
 * to that organization. Within one organization the names of the credentials
 * shared with it are unique (checked by the API, not here).
 */
export const sshCredentialShare = pgTable(
  "ssh_credential_share",
  {
    credentialId: uuid("credential_id")
      .notNull()
      .references(() => sshCredential.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.credentialId, table.organizationId] }),
    index("ssh_credential_share_organization_id_idx").on(table.organizationId),
  ]
)

/**
 * A machine a user's agent may run commands on over SSH: where it is, the
 * host key it must present and the credential it logs in with (the owner's
 * own or one shared with them). A deleted credential leaves the server
 * without one, unusable until its owner picks another.
 */
export const sshServer = pgTable(
  "ssh_server",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    host: text("host").notNull(),
    port: integer("port").default(22).notNull(),
    // `SHA256:` + unpadded Base64, as OpenSSH prints it.
    hostKeyFingerprint: text("host_key_fingerprint").notNull(),
    // Known only when the key was read from the server.
    hostKeyAlgorithm: text("host_key_algorithm"),
    credentialId: uuid("credential_id").references(() => sshCredential.id, {
      onDelete: "set null",
    }),
    lastUsedAt: timestamp("last_used_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("ssh_server_userId_name_idx").on(table.userId, table.name),
    index("ssh_server_credential_id_idx").on(table.credentialId),
  ]
)

/**
 * A named set of a user's own SSH servers: the only way servers are shared.
 * A server may be in several groups; deleting a group keeps its servers.
 */
export const sshServerGroup = pgTable(
  "ssh_server_group",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("ssh_server_group_userId_name_idx").on(
      table.userId,
      table.name
    ),
  ]
)

/** A server in a group; both belong to the same user (checked by the API). */
export const sshServerGroupMember = pgTable(
  "ssh_server_group_member",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => sshServerGroup.id, { onDelete: "cascade" }),
    serverId: uuid("server_id")
      .notNull()
      .references(() => sshServer.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.serverId] }),
    index("ssh_server_group_member_server_id_idx").on(table.serverId),
  ]
)

/**
 * An organization a server group is shared with: its members' agents can
 * run commands on every server in it with that server's credential, while
 * the group's owner still belongs to that organization. Within one
 * organization the names of the groups shared with it are unique (checked by
 * the API, not here).
 */
export const sshServerGroupShare = pgTable(
  "ssh_server_group_share",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => sshServerGroup.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.organizationId] }),
    index("ssh_server_group_share_organization_id_idx").on(
      table.organizationId
    ),
  ]
)

/**
 * One call of the MCP's `ssh` tool: run, timed out, refused before
 * connecting or failed on the way. Holds the command (cut and masked), never
 * its input or output. The server's name and owner are snapshots, so the
 * entry still reads, and its owner still sees it, after the server is
 * renamed or deleted.
 */
export const sshUsage = pgTable(
  "ssh_usage",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // The API key the call came with; null for a browser session. No foreign
    // key: the log outlives a revoked key.
    apiKeyId: text("api_key_id"),
    // No foreign keys: the log outlives the server.
    serverId: uuid("server_id"),
    serverOwnerId: text("server_owner_id"),
    // As the agent wrote it: `<name>` or `<organization>/<group>/<name>`.
    serverName: text("server_name").notNull(),
    command: text("command").notNull(),
    // "ran" | "timeout" | "refused" | "failed".
    outcome: text("outcome").notNull(),
    exitCode: integer("exit_code"),
    signal: text("signal"),
    // Why it was refused or failed, without secrets.
    detail: text("detail"),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("ssh_usage_userId_createdAt_idx").on(
      table.userId,
      table.createdAt.desc()
    ),
    index("ssh_usage_serverOwnerId_createdAt_idx").on(
      table.serverOwnerId,
      table.createdAt.desc()
    ),
    index("ssh_usage_createdAt_idx").on(table.createdAt),
  ]
)

export type SshCredential = typeof sshCredential.$inferSelect
export type NewSshCredential = typeof sshCredential.$inferInsert
export type SshCredentialShare = typeof sshCredentialShare.$inferSelect
export type SshServer = typeof sshServer.$inferSelect
export type NewSshServer = typeof sshServer.$inferInsert
export type SshServerGroup = typeof sshServerGroup.$inferSelect
export type NewSshServerGroup = typeof sshServerGroup.$inferInsert
export type SshServerGroupMember = typeof sshServerGroupMember.$inferSelect
export type SshServerGroupShare = typeof sshServerGroupShare.$inferSelect
export type SshUsage = typeof sshUsage.$inferSelect
export type NewSshUsage = typeof sshUsage.$inferInsert
