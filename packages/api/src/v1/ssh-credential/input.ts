import { z } from "zod"

const name = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .describe(
    "Name to pick it by: lowercase letters, digits and dashes, unique among the caller's SSH credentials"
  )

const description = z
  .string()
  .max(500)
  .nullable()
  .describe("What the credential is for; null for none")

const username = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[^\s\p{Cc}]+$/u, "El usuario no puede tener espacios")
  .describe("The user to log in as on the servers")

const password = z
  .string()
  .min(1)
  .max(1024)
  .describe("The password; write-only, never returned")

const privateKey = z
  .string()
  .min(1)
  .max(16384)
  .describe("The private key in OpenSSH or PEM format; write-only")

const passphrase = z
  .string()
  .min(1)
  .max(1024)
  .describe("The private key's passphrase; write-only")

const id = z.uuid().describe("Id of one of the caller's SSH credentials")

const secretCreate = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("password"), password }),
  z.object({
    kind: z.literal("key"),
    privateKey,
    passphrase: passphrase.nullable().default(null),
  }),
])

const secretUpdate = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("password"),
      password: password
        .optional()
        .describe("New password; omit to keep the stored one"),
    }),
    z.object({
      kind: z.literal("key"),
      privateKey: privateKey
        .optional()
        .describe("New private key; omit to keep the stored one"),
      passphrase: passphrase
        .nullable()
        .optional()
        .describe("New passphrase, null to remove it, omit to keep it"),
    }),
  ])
  .describe(
    "How it logs in; omit to keep everything. Changing the kind needs the new kind's password or key."
  )

export const sshCredentialInput = {
  create: z.object({
    name,
    description: description.default(null),
    username,
    secret: secretCreate,
  }),
  update: z.object({
    id,
    name: name.optional(),
    description: description.optional(),
    username: username.optional(),
    secret: secretUpdate.optional(),
  }),
  delete: z.object({ id }),
  share: z.object({
    id,
    organizationIds: z
      .array(z.string().min(1))
      .max(100)
      .describe(
        "Every organization to share it with, replacing the current ones; empty makes it private"
      ),
  }),
}
