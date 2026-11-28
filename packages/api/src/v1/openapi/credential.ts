import type {
  OpenApiCredential,
  OpenApiCredentialPart,
} from "@nonete/db/schema"
import {
  decryptValues,
  encryptValues,
  type SecretBinding,
  type SecretValues,
} from "#lib/cipher"
import type { MaskedValue } from "#v1/secret/request/mask"

// An API's credential and its ciphertext. Only the token, value, password or
// parts' values are encrypted, bound to the row, its API's owner and the
// `openapi-credential` purpose; the header name, parameter name, username
// and parts' locations and names are plain columns. A call turns a
// credential into the headers and query parameters it sets and the values
// its response must hide.

export const CREDENTIAL_KINDS = [
  "bearer",
  "header",
  "query",
  "basic",
  "custom",
] as const

export type CredentialKind = (typeof CREDENTIAL_KINDS)[number]

/** One header or query parameter of a `custom` credential, with its value. */
export type CredentialPart = OpenApiCredentialPart & { value: string }

/** A credential whole: where it goes and what it sends. */
export type ApiCredentialSecret =
  | { kind: "bearer"; token: string }
  | { kind: "header"; headerName: string; value: string }
  | { kind: "query"; paramName: string; value: string }
  | { kind: "basic"; username: string; password: string }
  | { kind: "custom"; parts: CredentialPart[] }

/** The plain columns a credential writes beside its ciphertext. */
export type CredentialColumns = {
  kind: CredentialKind
  headerName: string | null
  paramName: string | null
  username: string | null
  parts: OpenApiCredentialPart[] | null
}

/**
 * The key a part's value is stored under, and that identifies it on edit:
 * its location and name, a header's name lowercased.
 */
export function partKeyOf(part: OpenApiCredentialPart): string {
  if (part.location === "header") return `header:${part.name.toLowerCase()}`
  return `query:${part.name}`
}

const PURPOSE = "openapi-credential"

function bindingOf(row: { id: string; userId: string }): SecretBinding {
  return { secretId: row.id, userId: row.userId, purpose: PURPOSE }
}

function valuesOf(secret: ApiCredentialSecret): SecretValues {
  if (secret.kind === "bearer") return { token: secret.token }
  if (secret.kind === "basic") return { password: secret.password }
  if (secret.kind === "custom") {
    return Object.fromEntries(
      secret.parts.map((part) => [partKeyOf(part), part.value])
    )
  }
  return { value: secret.value }
}

export function columnsOf(secret: ApiCredentialSecret): CredentialColumns {
  const columns: CredentialColumns = {
    kind: secret.kind,
    headerName: null,
    paramName: null,
    username: null,
    parts: null,
  }
  if (secret.kind === "custom") {
    columns.parts = secret.parts.map(({ location, name }) => ({
      location,
      name,
    }))
  }
  if (secret.kind === "header") columns.headerName = secret.headerName
  if (secret.kind === "query") columns.paramName = secret.paramName
  if (secret.kind === "basic") columns.username = secret.username
  return columns
}

export function encryptApiCredential(
  secret: ApiCredentialSecret,
  row: { id: string; userId: string }
): string {
  return encryptValues(valuesOf(secret), bindingOf(row))
}

export function isCredentialKind(kind: string): kind is CredentialKind {
  return CREDENTIAL_KINDS.some((each) => each === kind)
}

type StoredCredential = Pick<
  OpenApiCredential,
  | "id"
  | "userId"
  | "kind"
  | "ciphertext"
  | "headerName"
  | "paramName"
  | "username"
  | "parts"
>

/** The parts of a `custom` credential with their values, or `null`. */
function partsWithValues(
  parts: OpenApiCredentialPart[] | null,
  values: SecretValues
): CredentialPart[] | null {
  if (parts === null || parts.length === 0) return null
  const whole: CredentialPart[] = []
  for (const part of parts) {
    const value = values[partKeyOf(part)]
    if (value === undefined) return null
    whole.push({ location: part.location, name: part.name, value })
  }
  return whole
}

/** The credential `row` holds, or `null` when it can't be decrypted. */
export function decryptApiCredential(
  row: StoredCredential
): ApiCredentialSecret | null {
  const values = decryptValues(row.ciphertext, bindingOf(row))
  if (values === null) return null
  if (row.kind === "custom") {
    const parts = partsWithValues(row.parts, values)
    if (parts === null) return null
    return { kind: "custom", parts }
  }
  if (row.kind === "bearer" && values.token !== undefined) {
    return { kind: "bearer", token: values.token }
  }
  if (row.kind === "basic" && values.password !== undefined) {
    if (row.username === null) return null
    return { kind: "basic", username: row.username, password: values.password }
  }
  const value = values.value
  if (value === undefined) return null
  if (row.kind === "header" && row.headerName !== null) {
    return { kind: "header", headerName: row.headerName, value }
  }
  if (row.kind === "query" && row.paramName !== null) {
    return { kind: "query", paramName: row.paramName, value }
  }
  return null
}

/** One header or query parameter a credential sets. */
export type CredentialEntry = { name: string; value: string }

/** What a credential adds to a request, and what it must hide after. */
export type CredentialApplication = {
  /** The headers it sets, names lowercase. */
  headers: CredentialEntry[]
  /** The query parameters it sets. */
  query: CredentialEntry[]
  masked: MaskedValue[]
}

function basicValue(username: string, password: string): string {
  return Buffer.from(`${username}:${password}`, "utf8").toString("base64")
}

function customApplication(
  parts: CredentialPart[],
  name: string
): CredentialApplication {
  const application: CredentialApplication = {
    headers: [],
    query: [],
    masked: [],
  }
  for (const part of parts) {
    if (part.location === "header") {
      application.headers.push({
        name: part.name.toLowerCase(),
        value: part.value,
      })
    } else {
      application.query.push({ name: part.name, value: part.value })
    }
    application.masked.push({ label: name, text: part.value })
  }
  return application
}

/** How `secret`, saved as `name`, goes into a request. */
export function applicationOf(
  secret: ApiCredentialSecret,
  name: string
): CredentialApplication {
  if (secret.kind === "custom") return customApplication(secret.parts, name)
  if (secret.kind === "bearer") {
    return {
      headers: [{ name: "authorization", value: `Bearer ${secret.token}` }],
      query: [],
      masked: [{ label: name, text: secret.token }],
    }
  }
  if (secret.kind === "header") {
    return {
      headers: [{ name: secret.headerName.toLowerCase(), value: secret.value }],
      query: [],
      masked: [{ label: name, text: secret.value }],
    }
  }
  if (secret.kind === "query") {
    return {
      headers: [],
      query: [{ name: secret.paramName, value: secret.value }],
      masked: [{ label: name, text: secret.value }],
    }
  }
  const encoded = basicValue(secret.username, secret.password)
  return {
    headers: [{ name: "authorization", value: `Basic ${encoded}` }],
    query: [],
    masked: [
      { label: name, text: encoded },
      { label: name, text: secret.password },
      { label: name, text: secret.username },
    ],
  }
}
