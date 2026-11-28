import { z } from "zod"
import { CREDENTIAL_KINDS } from "#v1/openapi/credential"
import { OPERATION_HTTP_METHODS } from "#v1/openapi/operations"

const organization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

const status = z
  .enum(["usable", "credential-unreadable"])
  .describe(
    "Whether it can be called: usable, or its credential can't be decrypted (the encryption key changed) and must be saved again"
  )

const apiFields = {
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  effectiveBaseUrl: z
    .string()
    .nullable()
    .describe("Where calls go: the base URL, else the document's server"),
  title: z.string().nullable().describe("The document's info.title"),
  version: z.string().nullable().describe("The document's info.version"),
  operationCount: z.number(),
  fetchedAt: z.string().describe("When the stored document was downloaded"),
  hasCredential: z.boolean().describe("Whether calls carry a credential"),
  allowWrite: z.boolean(),
  status,
  lastUsedAt: z.string().nullable(),
}

const api = z.object({
  ...apiFields,
  specUrl: z.string(),
  baseUrl: z.string().nullable(),
  fetchError: z
    .string()
    .nullable()
    .describe("Why the last refresh failed, until one succeeds"),
  fetchErrorAt: z.string().nullable(),
  credential: z
    .object({
      kind: z.enum(CREDENTIAL_KINDS),
      headerName: z
        .string()
        .nullable()
        .describe("For a header credential: the header it sets"),
      paramName: z
        .string()
        .nullable()
        .describe("For a query credential: the query parameter it sets"),
      username: z
        .string()
        .nullable()
        .describe("For a basic credential: its user"),
    })
    .nullable()
    .describe(
      "Where its credential goes, never its token, value or password; null without one"
    ),
  organizations: z
    .array(organization)
    .describe("The organizations it is shared with, by name"),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const sharedApi = z.object({
  ...apiFields,
  organization: organization.describe("The organization it comes through"),
  ownerName: z.string(),
  address: z
    .string()
    .describe("How an agent calls it: <organization slug>/<name>"),
})

const operation = z.object({
  id: z.string(),
  method: z.enum(OPERATION_HTTP_METHODS),
  path: z.string(),
  summary: z.string().nullable(),
  tags: z.array(z.string()),
  deprecated: z.boolean(),
})

export const openApiOutput = {
  api,
  sharedApi,
  list: z.object({
    enabled: z
      .boolean()
      .describe(
        "Whether the server has APIs configured (SECRETS_ENCRYPTION_KEY)"
      ),
    apis: z.array(api),
    shared: z
      .array(sharedApi)
      .describe(
        "APIs other users share with the caller, once per organization, by organization slug and name"
      ),
  }),
  create: api,
  update: api,
  refresh: api,
  delete: z.object({ id: z.string(), success: z.boolean() }),
  operations: z.object({ operations: z.array(operation) }),
  share: api,
}
