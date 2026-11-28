import { z } from "zod"

const organization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

export const serverStatus = z
  .enum([
    "usable",
    "no-credential",
    "credential-unavailable",
    "credential-unreadable",
  ])
  .describe(
    "Whether commands can run on it: usable, or why not (no credential, its credential no longer shared with the owner, or unreadable after a key change)"
  )

const serverFields = {
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  host: z.string(),
  port: z.number().int(),
  hostKeyFingerprint: z.string(),
  hostKeyAlgorithm: z.string().nullable(),
  status: serverStatus,
}

const server = z.object({
  ...serverFields,
  credential: z
    .object({
      id: z.string(),
      name: z.string(),
      reference: z
        .string()
        .describe(
          "<name> for an own credential, <organization>/<name> for a shared one"
        ),
      username: z.string(),
    })
    .nullable()
    .describe(
      "The credential it logs in with; null when it has none or it is no longer available"
    ),
  groups: z
    .array(z.object({ id: z.string(), name: z.string() }))
    .describe("The caller's groups it is in"),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const sharedServer = z.object({
  ...serverFields,
  username: z
    .string()
    .nullable()
    .describe(
      "The user it logs in as; null when its credential is unavailable"
    ),
  organization: organization.describe("The organization it comes through"),
  group: z
    .object({ id: z.string(), name: z.string() })
    .describe("The group it comes through"),
  ownerName: z.string(),
  address: z
    .string()
    .describe("What the agent calls it: <organization>/<group>/<server>"),
})

const usageEntry = z.object({
  id: z.string(),
  user: z
    .object({ id: z.string(), name: z.string() })
    .nullable()
    .describe("Who made the call; null when that user no longer exists"),
  apiKeyId: z.string().nullable(),
  serverId: z.string().nullable(),
  serverName: z.string().describe("As the agent wrote it"),
  command: z.string().describe("Cut to 1000 characters, secrets masked"),
  outcome: z.enum(["ran", "timeout", "refused", "failed"]),
  exitCode: z.number().int().nullable(),
  signal: z.string().nullable(),
  detail: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  createdAt: z.string(),
})

export const sshServerOutput = {
  server,
  sharedServer,
  list: z.object({
    enabled: z
      .boolean()
      .describe(
        "Whether the server has SSH configured (SECRETS_ENCRYPTION_KEY)"
      ),
    servers: z.array(server),
    shared: z
      .array(sharedServer)
      .describe(
        "Servers of groups other users share with the caller, once per organization and group"
      ),
  }),
  create: server,
  update: server,
  delete: z.object({ id: z.string(), success: z.boolean() }),
  scanHostKey: z.object({
    algorithm: z.string().nullable(),
    fingerprint: z.string(),
  }),
  usage: z.object({
    entries: z.array(usageEntry),
    nextCursor: z.string().nullable(),
  }),
}
