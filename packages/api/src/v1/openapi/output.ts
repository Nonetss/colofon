import { z } from "zod"
import { CLIENT_AUTHS, CREDENTIAL_KINDS } from "#v1/openapi/credential/secret"
import { OPERATION_HTTP_METHODS } from "#v1/openapi/document/operations"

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
  fetchedAt: z
    .string()
    .describe("When the stored document was downloaded or written"),
  hasCredential: z.boolean().describe("Whether calls carry a credential"),
  allowWrite: z.boolean(),
  allowSelfSigned: z
    .boolean()
    .describe("Whether its TLS certificate is not verified"),
  readTags: z
    .array(z.string())
    .describe(
      "Tags of the document whose operations count as reading whatever their method"
    ),
  status,
  lastUsedAt: z.string().nullable(),
}

const api = z.object({
  ...apiFields,
  specUrl: z
    .string()
    .nullable()
    .describe("Where the document is downloaded from; null when written here"),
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
      parts: z
        .array(
          z.object({ location: z.enum(["header", "query"]), name: z.string() })
        )
        .nullable()
        .describe(
          "For a custom credential: each header and query parameter it sets, never their values"
        ),
      clientId: z
        .string()
        .nullable()
        .describe("For an oauth2 credential: its client id"),
      tokenUrl: z
        .string()
        .nullable()
        .describe(
          "For an oauth2 credential: where its access token is asked for"
        ),
      scope: z
        .string()
        .nullable()
        .describe(
          "For an oauth2 credential: the scope asked for; null for the server's default"
        ),
      clientAuth: z
        .enum(CLIENT_AUTHS)
        .nullable()
        .describe(
          "For an oauth2 credential: how its client authenticates at the token URL, body or basic"
        ),
    })
    .nullable()
    .describe(
      "Where its credential goes, never its token, value, password, parts' values, client secret or access token; null without one"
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
  reading: z
    .boolean()
    .describe(
      "Whether it counts as reading (a GET, HEAD or OPTIONS, or one of the API's read tags), so it can be called without allowing writing"
    ),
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
  document: z.object({
    text: z.string().describe("The written document, as it was written"),
  }),
}
