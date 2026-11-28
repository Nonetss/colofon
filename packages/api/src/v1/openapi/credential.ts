import type { OpenApiCredential } from "@nonete/db/schema"
import {
  decryptValues,
  encryptValues,
  type SecretBinding,
  type SecretValues,
} from "#lib/cipher"
import type { MaskedValue } from "#v1/secret/request/mask"

// An API's credential and its ciphertext. Only the token, value or password
// is encrypted, bound to the row, its API's owner and the
// `openapi-credential` purpose; the header name, parameter name and username
// are plain columns. A call turns a credential into the header or query
// parameter it sets and the values its response must hide.

export const CREDENTIAL_KINDS = ["bearer", "header", "query", "basic"] as const

export type CredentialKind = (typeof CREDENTIAL_KINDS)[number]

/** A credential whole: where it goes and what it sends. */
export type ApiCredentialSecret =
  | { kind: "bearer"; token: string }
  | { kind: "header"; headerName: string; value: string }
  | { kind: "query"; paramName: string; value: string }
  | { kind: "basic"; username: string; password: string }

/** The plain columns a credential writes beside its ciphertext. */
export type CredentialColumns = {
  kind: CredentialKind
  headerName: string | null
  paramName: string | null
  username: string | null
}

const PURPOSE = "openapi-credential"

function bindingOf(row: { id: string; userId: string }): SecretBinding {
  return { secretId: row.id, userId: row.userId, purpose: PURPOSE }
}

function valuesOf(secret: ApiCredentialSecret): SecretValues {
  if (secret.kind === "bearer") return { token: secret.token }
  if (secret.kind === "basic") return { password: secret.password }
  return { value: secret.value }
}

export function columnsOf(secret: ApiCredentialSecret): CredentialColumns {
  const columns: CredentialColumns = {
    kind: secret.kind,
    headerName: null,
    paramName: null,
    username: null,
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
>

/** The credential `row` holds, or `null` when it can't be decrypted. */
export function decryptApiCredential(
  row: StoredCredential
): ApiCredentialSecret | null {
  const values = decryptValues(row.ciphertext, bindingOf(row))
  if (values === null) return null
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

/** What a credential adds to a request, and what it must hide after. */
export type CredentialApplication = {
  /** The header it sets, lowercase, or `null` for a query credential. */
  header: { name: string; value: string } | null
  /** The query parameter it sets, or `null` for a header credential. */
  query: { name: string; value: string } | null
  masked: MaskedValue[]
}

function basicValue(username: string, password: string): string {
  return Buffer.from(`${username}:${password}`, "utf8").toString("base64")
}

/** How `secret`, saved as `name`, goes into a request. */
export function applicationOf(
  secret: ApiCredentialSecret,
  name: string
): CredentialApplication {
  if (secret.kind === "bearer") {
    return {
      header: { name: "authorization", value: `Bearer ${secret.token}` },
      query: null,
      masked: [{ label: name, text: secret.token }],
    }
  }
  if (secret.kind === "header") {
    return {
      header: { name: secret.headerName.toLowerCase(), value: secret.value },
      query: null,
      masked: [{ label: name, text: secret.value }],
    }
  }
  if (secret.kind === "query") {
    return {
      header: null,
      query: { name: secret.paramName, value: secret.value },
      masked: [{ label: name, text: secret.value }],
    }
  }
  const encoded = basicValue(secret.username, secret.password)
  return {
    header: { name: "authorization", value: `Basic ${encoded}` },
    query: null,
    masked: [
      { label: name, text: encoded },
      { label: name, text: secret.password },
      { label: name, text: secret.username },
    ],
  }
}
