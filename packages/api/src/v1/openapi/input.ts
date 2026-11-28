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

const credentialCreate = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("bearer"), token }),
    z.object({ kind: z.literal("header"), headerName, value }),
    z.object({ kind: z.literal("query"), paramName, value }),
    z.object({ kind: z.literal("basic"), username, password }),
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
  ])
  .nullable()
  .describe(
    "The API's credential: omit to keep it, null to remove it. Omitted parts keep the stored ones; a new or changed kind needs all its parts."
  )

const allowWrite = z
  .boolean()
  .describe("Whether POST, PUT, PATCH and DELETE operations may be called")

const id = z.uuid().describe("Id of one of the caller's APIs")

export const openApiInput = {
  create: z.object({
    name,
    description: description.default(null),
    specUrl,
    baseUrl: baseUrl.default(null),
    credential: credentialCreate.nullable().default(null),
    allowWrite: allowWrite.default(false),
  }),
  update: z.object({
    id,
    name: name.optional(),
    description: description.optional(),
    specUrl: specUrl
      .optional()
      .describe("A new document URL; the document is downloaded again"),
    baseUrl: baseUrl.optional(),
    credential: credentialUpdate.optional(),
    allowWrite: allowWrite.optional(),
  }),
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
