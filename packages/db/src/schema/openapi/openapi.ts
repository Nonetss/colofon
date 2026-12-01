import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"

import { organization, user } from "#schema/auth"

/** Where one part of a "custom" credential goes. */
export type OpenApiCredentialPart = {
  location: "header" | "query"
  name: string
}

/**
 * An HTTP API a user's agent may call, read from its OpenAPI document. The
 * document is downloaded from `specUrl`, or written on the platform (its
 * text in `open_api_document`), and stored parsed (upgraded to OpenAPI 3) so
 * calls don't depend on its host. Its credential, when it needs one, is its own row in
 * `open_api_credential`.
 */
export const openApi = pgTable(
  "open_api",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    // Where the document is downloaded from; null when it is written here.
    specUrl: text("spec_url"),
    // Overrides the document's servers when set.
    baseUrl: text("base_url"),
    allowWrite: boolean("allow_write").default(false).notNull(),
    // Its TLS certificate isn't verified, for a self-signed one.
    allowSelfSigned: boolean("allow_self_signed").default(false).notNull(),
    // Tags of the document whose operations count as reading whatever their
    // method, so a read-only API can call them.
    readTags: text("read_tags").array().default([]).notNull(),
    document: jsonb("document").$type<Record<string, unknown>>().notNull(),
    title: text("title"),
    version: text("version"),
    // The base URL the document declares, resolved; null when it has none.
    serverUrl: text("server_url"),
    operationCount: integer("operation_count").default(0).notNull(),
    fetchedAt: timestamp("fetched_at").notNull(),
    // The last refresh's failure, kept until a refresh succeeds.
    fetchError: text("fetch_error"),
    fetchErrorAt: timestamp("fetch_error_at"),
    lastUsedAt: timestamp("last_used_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("open_api_userId_name_idx").on(table.userId, table.name),
  ]
)

/**
 * The text of a document written on the platform, as its owner wrote it, to
 * keep editing it. Only an API without `spec_url` has a row: it is the
 * exception, megabytes long, and read only to be edited or downloaded.
 */
export const openApiDocument = pgTable("open_api_document", {
  apiId: uuid("api_id")
    .primaryKey()
    .references(() => openApi.id, { onDelete: "cascade" }),
  text: text("text").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
})

/**
 * An organization an API is shared with: its members' agents can call it
 * with its credential, while its owner still belongs to that organization.
 * Within one organization the names of the APIs shared with it are unique
 * (checked by the API, not here).
 */
export const openApiShare = pgTable(
  "open_api_share",
  {
    apiId: uuid("api_id")
      .notNull()
      .references(() => openApi.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.apiId, table.organizationId] }),
    index("open_api_share_organization_id_idx").on(table.organizationId),
  ]
)

/** How an "oauth2" credential's client authenticates at its token URL. */
export type OpenApiClientAuth = "body" | "basic"

/**
 * The credential one API is called with, at most one per API. `kind` says
 * where it goes: "bearer" (`Authorization: Bearer`), "header" (`headerName`),
 * "query" (`paramName`), "basic" (`username` plus a password), "custom"
 * (`parts`, several headers and query parameters) or "oauth2" (a client
 * credentials grant: `username` is the client id, `tokenUrl`, `scope` and
 * `clientAuth` say where and how the access token is asked for, and calls
 * carry that token as `Authorization: Bearer`). The token, value,
 * password, parts' values or client secret are encrypted into `ciphertext` (AES-256-GCM under
 * `SECRETS_ENCRYPTION_KEY`, bound to the row's id and its API's owner) and
 * never leaves the backend; only a call of its API decrypts it.
 */
export const openApiCredential = pgTable(
  "open_api_credential",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    apiId: uuid("api_id")
      .notNull()
      .references(() => openApi.id, { onDelete: "cascade" }),
    // The API's owner, which the ciphertext is bound to.
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // "bearer" | "header" | "query" | "basic" | "custom" | "oauth2".
    kind: text("kind").notNull(),
    // Set only for the kind that uses it.
    headerName: text("header_name"),
    paramName: text("param_name"),
    // A "basic" credential's user, or an "oauth2" credential's client id.
    username: text("username"),
    // Where an "oauth2" credential asks for its access token.
    tokenUrl: text("token_url"),
    // The scope an "oauth2" credential asks for; null for the server's
    // default.
    scope: text("scope"),
    // How an "oauth2" credential's client authenticates: its id and secret in
    // the form ("body") or in `Authorization: Basic` ("basic").
    clientAuth: text("client_auth").$type<OpenApiClientAuth>(),
    // Where each part of a "custom" credential goes; its values are in the
    // ciphertext.
    parts: jsonb("parts").$type<OpenApiCredentialPart[]>(),
    // Base64 of iv ‖ ciphertext ‖ tag.
    ciphertext: text("ciphertext").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  },
  (table) => [uniqueIndex("open_api_credential_api_id_idx").on(table.apiId)]
)

export type OpenApi = typeof openApi.$inferSelect
export type NewOpenApi = typeof openApi.$inferInsert
export type OpenApiShare = typeof openApiShare.$inferSelect
export type OpenApiCredential = typeof openApiCredential.$inferSelect
export type NewOpenApiCredential = typeof openApiCredential.$inferInsert
