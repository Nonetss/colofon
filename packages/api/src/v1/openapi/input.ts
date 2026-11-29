import { z } from "zod"
import { FORBIDDEN_HEADERS } from "#v1/secret/request/plan"

export const name = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .describe(
    "Name the agent calls it by: lowercase letters, digits and dashes, unique among the caller's APIs"
  )

export const description = z
  .string()
  .max(500)
  .nullable()
  .describe("What the API is for, for an agent; null for none")

const httpUrl = z.url({
  protocol: /^https?$/,
  error: "Escribe una dirección http:// o https:// completa",
})

export const specUrl = httpUrl
  .max(2048)
  .describe("Absolute http(s) URL of the API's OpenAPI document, JSON or YAML")

/** The largest document, written or downloaded. */
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024

export const documentText = z
  .string()
  .min(1)
  // In characters here; the store measures the bytes.
  .max(MAX_DOCUMENT_BYTES)
  .describe(
    "The OpenAPI document itself (3.0, 3.1 or Swagger 2.0, JSON or YAML), stored on the platform instead of downloaded from specUrl"
  )

export const ONE_SOURCE =
  "Da la URL del documento o el documento, una de las dos cosas"

export const baseUrl = httpUrl
  .max(2048)
  .refine((value) => !value.includes("?") && !value.includes("#"), {
    message: "La URL base no puede tener ? ni #",
  })
  .nullable()
  .describe(
    "Absolute http(s) URL calls go to, overriding the document's servers; null to use the document's first server"
  )

const secretValue = z.string().min(1).max(8192)

/** Headers a credential can't set: those `request` refuses, and two more. */
const CREDENTIAL_FORBIDDEN_HEADERS: readonly string[] = [
  ...FORBIDDEN_HEADERS,
  "content-type",
  "cookie",
]

const headerName = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/,
    "El nombre de la cabecera solo admite letras, dígitos y - _ . ! # $ % & ' * + ^ ` | ~"
  )
  .refine(
    (value) => !CREDENTIAL_FORBIDDEN_HEADERS.includes(value.toLowerCase()),
    { message: "Esa cabecera no se puede usar para una credencial" }
  )
  .describe("The header the value goes in, such as X-Api-Key")

const paramName = z
  .string()
  .min(1)
  .max(64)
  .regex(
    /^[^\s&=#]+$/,
    "El nombre del parámetro no puede tener espacios, &, = ni #"
  )
  .describe("The query parameter the value goes in, such as api_key")

const username = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[^:]+$/, "El usuario no puede tener dos puntos")
  .describe("The basic authentication user")

const token = secretValue.describe(
  "The token sent as Authorization: Bearer; write-only, never returned"
)
const value = secretValue.describe("The value; write-only, never returned")
const password = secretValue.describe(
  "The basic authentication password; write-only, never returned"
)

const PART_LOCATIONS = ["header", "query"] as const

function partKey(part: { location: string; name: string }): string {
  if (part.location === "header") return `header:${part.name.toLowerCase()}`
  return `query:${part.name}`
}

/** Whether no two parts share a location and name (headers ignoring case). */
function distinctParts(parts: { location: string; name: string }[]): boolean {
  return new Set(parts.map(partKey)).size === parts.length
}

const DISTINCT_PARTS = {
  message: "Hay dos partes con la misma cabecera o el mismo parámetro",
}

function partsOf<Value extends z.ZodType>(partValue: Value) {
  return z
    .array(
      z.discriminatedUnion("location", [
        z.object({
          location: z.literal(PART_LOCATIONS[0]),
          name: headerName.describe("The header this part goes in"),
          value: partValue,
        }),
        z.object({
          location: z.literal(PART_LOCATIONS[1]),
          name: paramName.describe("The query parameter this part goes in"),
          value: partValue,
        }),
      ])
    )
    .min(1)
    .max(10)
    .refine(distinctParts, DISTINCT_PARTS)
}

const partsCreate = partsOf(value).describe(
  "Every header and query parameter the key sends, each with its value"
)

const partsUpdate = partsOf(
  value
    .optional()
    .describe(
      "New value; omit to keep the stored value of the part with the same location and name"
    )
).describe(
  "The whole list of parts; a part without a value keeps the stored value of the part with the same location and name"
)

const credentialCreate = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("bearer"), token }),
    z.object({ kind: z.literal("header"), headerName, value }),
    z.object({ kind: z.literal("query"), paramName, value }),
    z.object({ kind: z.literal("basic"), username, password }),
    z.object({ kind: z.literal("custom"), parts: partsCreate }),
  ])
  .describe(
    "The API's credential: where it goes and what it sends; null for an API without authentication"
  )

/** A credential as an edit writes it: omitted parts keep the stored ones. */
export const credentialUpdate = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("bearer"),
      token: token
        .optional()
        .describe("New token; omit to keep the stored one"),
    }),
    z.object({
      kind: z.literal("header"),
      headerName: headerName.optional(),
      value: value
        .optional()
        .describe("New value; omit to keep the stored one"),
    }),
    z.object({
      kind: z.literal("query"),
      paramName: paramName.optional(),
      value: value
        .optional()
        .describe("New value; omit to keep the stored one"),
    }),
    z.object({
      kind: z.literal("basic"),
      username: username.optional(),
      password: password
        .optional()
        .describe("New password; omit to keep the stored one"),
    }),
    z.object({ kind: z.literal("custom"), parts: partsUpdate }),
  ])
  .nullable()
  .describe(
    "The API's credential: omit to keep it, null to remove it. Omitted parts keep the stored ones; a new or changed kind needs all its parts."
  )

const allowWrite = z
  .boolean()
  .describe("Whether POST, PUT, PATCH and DELETE operations may be called")

export const allowSelfSigned = z
  .boolean()
  .describe(
    "Don't verify the TLS certificate of its calls and of its document's download, for a self-signed or incomplete one; the key could then be intercepted"
  )

export const readTags = z
  .array(z.string().min(1).max(200))
  .max(20)
  .refine((tags) => new Set(tags).size === tags.length, {
    message: "Hay etiquetas repetidas",
  })
  .describe(
    "Tags of the document whose operations count as reading whatever their method, so they can be called without allowing writing"
  )

const id = z.uuid().describe("Id of one of the caller's APIs")

export const openApiInput = {
  create: z
    .object({
      name,
      description: description.default(null),
      specUrl: specUrl.optional(),
      document: documentText.optional(),
      baseUrl: baseUrl.default(null),
      credential: credentialCreate.nullable().default(null),
      allowWrite: allowWrite.default(false),
      allowSelfSigned: allowSelfSigned.default(false),
      readTags: readTags.default([]),
    })
    .refine(
      (value) =>
        (value.specUrl === undefined) !== (value.document === undefined),
      { message: ONE_SOURCE, path: ["specUrl"] }
    ),
  update: z
    .object({
      id,
      name: name.optional(),
      description: description.optional(),
      specUrl: specUrl
        .optional()
        .describe(
          "A new document URL; the document is downloaded again, replacing a written one"
        ),
      document: documentText
        .optional()
        .describe(
          "A new document, written here; it replaces the stored one or the document URL"
        ),
      baseUrl: baseUrl.optional(),
      credential: credentialUpdate.optional(),
      allowWrite: allowWrite.optional(),
      allowSelfSigned: allowSelfSigned.optional(),
      readTags: readTags.optional(),
    })
    .refine(
      (value) => value.specUrl === undefined || value.document === undefined,
      { message: ONE_SOURCE, path: ["specUrl"] }
    ),
  document: z.object({ id }),
  delete: z.object({ id }),
  refresh: z.object({ id }),
  operations: z.object({
    id: z
      .uuid()
      .describe("Id of an API the caller owns or that is shared with them"),
  }),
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
