import { z } from "zod"

const organization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

const credentialFields = {
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  username: z.string(),
  kind: z.enum(["password", "key"]),
  hasPassphrase: z.boolean(),
  publicKeyFingerprint: z
    .string()
    .nullable()
    .describe("SHA-256 fingerprint of a key credential's public key"),
  unreadable: z
    .boolean()
    .describe(
      "The stored password or key can't be decrypted (the encryption key changed); save it again"
    ),
}

const credential = z.object({
  ...credentialFields,
  organizations: z
    .array(organization)
    .describe("The organizations it is shared with, by name"),
  servers: z
    .array(z.object({ id: z.string(), name: z.string() }))
    .describe("The caller's servers that log in with it"),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const sharedCredential = z.object({
  ...credentialFields,
  organization: organization.describe("The organization it comes through"),
  ownerName: z.string(),
  reference: z
    .string()
    .describe("How a server picks it: <organization slug>/<name>"),
})

export const sshCredentialOutput = {
  credential,
  sharedCredential,
  list: z.object({
    enabled: z
      .boolean()
      .describe(
        "Whether the server has SSH configured (SECRETS_ENCRYPTION_KEY)"
      ),
    credentials: z.array(credential),
    shared: z
      .array(sharedCredential)
      .describe(
        "Credentials other users share with the caller, once per organization, by organization slug and name"
      ),
  }),
  create: credential,
  update: credential,
  delete: z.object({ id: z.string(), success: z.boolean() }),
  share: credential,
}
