import type {
  OpenApiClientAuth,
  OpenApiCredential,
  OpenApiCredentialPart,
} from "@nonete/db/schema"
import {
  decryptValues,
  encryptValues,
  type SecretBinding,
  type SecretValues,
} from "#lib/crypto/cipher"
import type { MaskedValue } from "#lib/http/mask"

// An API's credential and its ciphertext. Only the token, value, password,
// parts' values or client secret are encrypted, bound to the row, its API's
// owner and the `openapi-credential` purpose; the header name, parameter
// name, username, parts' locations and names, and an OAuth2 client's id,
// token URL, scope and authentication are plain columns. A call turns a
// credential into the headers and query parameters it sets and the values
// its response must hide; an `oauth2` one first needs its access token
// (`credential/oauth2.ts`).

export const CREDENTIAL_KINDS = [
  "bearer",
  "header",
  "query",
  "basic",
  "custom",
  "oauth2",
] as const

export type CredentialKind = (typeof CREDENTIAL_KINDS)[number]

/** One header or query parameter of a `custom` credential, with its value. */
export type CredentialPart = OpenApiCredentialPart & { value: string }

export const CLIENT_AUTHS = [
  "body",
  "basic",
] as const satisfies readonly OpenApiClientAuth[]

/** An OAuth2 client credentials grant: where and how it asks for a token. */
export type OAuth2Secret = {
  kind: "oauth2"
  tokenUrl: string
  clientId: string
  clientSecret: string
  /** The scope asked for; `null` for the server's default. */
  scope: string | null
  clientAuth: OpenApiClientAuth
}

/** A credential sent as it is stored, with no token to ask for first. */
export type StaticCredentialSecret =
  | { kind: "bearer"; token: string }
  | { kind: "header"; headerName: string; value: string }
  | { kind: "query"; paramName: string; value: string }
  | { kind: "basic"; username: string; password: string }
  | { kind: "custom"; parts: CredentialPart[] }

/** A credential whole: where it goes and what it sends. */
export type ApiCredentialSecret = StaticCredentialSecret | OAuth2Secret

/** The plain columns a credential writes beside its ciphertext. */
export type CredentialColumns = {
  kind: CredentialKind
  headerName: string | null
  paramName: string | null
  username: string | null
  parts: OpenApiCredentialPart[] | null
  tokenUrl: string | null
  scope: string | null
  clientAuth: OpenApiClientAuth | null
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
  if (secret.kind === "oauth2") return { clientSecret: secret.clientSecret }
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
    tokenUrl: null,
    scope: null,
    clientAuth: null,
  }
  if (secret.kind === "oauth2") {
    columns.username = secret.clientId
    columns.tokenUrl = secret.tokenUrl
    columns.scope = secret.scope
    columns.clientAuth = secret.clientAuth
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

export function isClientAuth(value: string): value is OpenApiClientAuth {
  return CLIENT_AUTHS.some((each) => each === value)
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
  | "tokenUrl"
  | "scope"
  | "clientAuth"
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

/** The `oauth2` credential `row` holds with `values`, or `null`. */
function oauth2Of(
  row: StoredCredential,
  values: SecretValues
): OAuth2Secret | null {
  const { clientSecret } = values
  if (clientSecret === undefined) return null
  if (row.tokenUrl === null || row.username === null) return null
  if (row.clientAuth === null || !isClientAuth(row.clientAuth)) return null
  return {
    kind: "oauth2",
    tokenUrl: row.tokenUrl,
    clientId: row.username,
    clientSecret,
    scope: row.scope,
    clientAuth: row.clientAuth,
  }
}

/** The credential `row` holds, or `null` when it can't be decrypted. */
export function decryptApiCredential(
  row: StoredCredential
): ApiCredentialSecret | null {
  const values = decryptValues(row.ciphertext, bindingOf(row))
  if (values === null) return null
  if (row.kind === "oauth2") return oauth2Of(row, values)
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

export function basicValue(username: string, password: string): string {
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

/** `text` encoded as `application/x-www-form-urlencoded` writes it. */
function formEncoded(text: string): string {
  return encodeURIComponent(text).replace(/%20/g, "+")
}

/**
 * The `Authorization: Basic` value an OAuth2 client authenticates with: its
 * id and secret form-encoded first (RFC 6749, section 2.3.1).
 */
export function clientBasicValue(secret: OAuth2Secret): string {
  return basicValue(
    formEncoded(secret.clientId),
    formEncoded(secret.clientSecret)
  )
}

/** The headers (lowercase) and query parameters a credential sets. */
export type CredentialTargets = { headers: string[]; query: string[] }

/** Where `secret` goes, known before any token is asked for. */
export function targetsOf(secret: ApiCredentialSecret): CredentialTargets {
  if (secret.kind === "oauth2") return { headers: ["authorization"], query: [] }
  const application = applicationOf(secret, "")
  return {
    headers: application.headers.map((entry) => entry.name),
    query: application.query.map((entry) => entry.name),
  }
}

/**
 * How an `oauth2` credential's access token, saved as `name`, goes into a
 * request: the token and the client secret are both hidden after.
 */
export function oauth2Application(
  secret: OAuth2Secret,
  accessToken: string,
  name: string
): CredentialApplication {
  return {
    headers: [{ name: "authorization", value: `Bearer ${accessToken}` }],
    query: [],
    masked: [
      { label: name, text: accessToken },
      { label: name, text: secret.clientSecret },
      { label: name, text: clientBasicValue(secret) },
    ],
  }
}

/** How `secret`, saved as `name`, goes into a request. */
export function applicationOf(
  secret: StaticCredentialSecret,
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
