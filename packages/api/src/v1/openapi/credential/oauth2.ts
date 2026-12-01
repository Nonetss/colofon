import { createHash } from "node:crypto"
import { createMasker } from "#lib/http/mask"
import { type FetchLike, type SentResponse, send } from "#lib/http/send"
import {
  type ApiCredentialSecret,
  applicationOf,
  type CredentialApplication,
  clientBasicValue,
  type OAuth2Secret,
  oauth2Application,
} from "#v1/openapi/credential/secret"

// The access token of an `oauth2` credential (a client credentials grant):
// asked for at its token URL with the client's id and secret, never
// following a redirect (it would carry the secret elsewhere), kept in memory
// until shortly before it expires, and asked for again when the API answers
// 401. Tokens are kept by a hash of everything the credential is made of, so
// an edited credential asks for a new one, and concurrent calls share one
// request. The backend is a single instance, so memory is enough. Neither the
// client secret nor a token reaches a failure's text.

export type TokenOptions = {
  fetch: FetchLike
  /** Don't verify the token URL's certificate. */
  unverified: boolean
  /** The clock, in milliseconds; `Date.now` outside tests. */
  now?: () => number
}

/** Why no access token could be had. */
export type TokenFailure =
  | { kind: "unreachable"; detail: string }
  | { kind: "redirect"; status: number }
  | {
      kind: "refused"
      status: number
      error: string | null
      description: string | null
    }
  | { kind: "invalid" }
  | { kind: "token-type"; tokenType: string }

export type TokenResult =
  | { ok: true; token: string }
  | { ok: false; failure: TokenFailure }

type Granted =
  | { ok: true; token: string; expiresIn: number | null }
  | { ok: false; failure: TokenFailure }

const TOKEN_TIMEOUT_MS = 15_000
const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024
/** How long a token without `expires_in` is kept, in seconds. */
const DEFAULT_LIFETIME_S = 60
/** A token is renewed this much before it expires, at most... */
const MAX_MARGIN_S = 30
/** ...and at most this share of its lifetime, for very short ones. */
const MARGIN_SHARE = 0.2
/** The longest error text kept from the token URL's answer. */
const MAX_ERROR_TEXT = 300

type CachedToken = { token: string; expiresAt: number }

const tokens = new Map<string, CachedToken>()
const pending = new Map<string, Promise<TokenResult>>()

/** Forgets every token; for tests. */
export function clearTokenCache(): void {
  tokens.clear()
  pending.clear()
}

function clockOf(options: TokenOptions): () => number {
  if (options.now === undefined) return Date.now
  return options.now
}

function cacheKeyOf(secret: OAuth2Secret): string {
  const parts = [
    secret.tokenUrl,
    secret.clientId,
    secret.clientSecret,
    secret.scope,
    secret.clientAuth,
  ]
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex")
}

/** How long a token that lasts `expiresIn` seconds is kept, in ms. */
export function keptFor(expiresIn: number | null): number {
  if (expiresIn === null) return DEFAULT_LIFETIME_S * 1000
  const margin = Math.min(MAX_MARGIN_S, expiresIn * MARGIN_SHARE)
  return Math.max(0, expiresIn - margin) * 1000
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function jsonOf(response: SentResponse): Record<string, unknown> | null {
  if (response.body.kind !== "text") return null
  try {
    const parsed: unknown = JSON.parse(response.body.text)
    if (isRecord(parsed)) return parsed
    return null
  } catch {
    return null
  }
}

function stringField(
  json: Record<string, unknown> | null,
  key: string
): string | null {
  const value = json?.[key]
  if (typeof value !== "string" || value === "") return null
  return value
}

function expiresInOf(json: Record<string, unknown>): number | null {
  const value = json.expires_in
  const seconds = typeof value === "string" ? Number(value) : value
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return null
  if (seconds <= 0) return null
  return seconds
}

/** A text of the token URL's answer, masked and cut short. */
function shortText(text: string | null, mask: (text: string) => string) {
  if (text === null) return null
  return mask(text).slice(0, MAX_ERROR_TEXT)
}

function grantedOf(
  response: SentResponse,
  mask: (text: string) => string
): Granted {
  const { status } = response
  if (status >= 300 && status < 400) {
    return { ok: false, failure: { kind: "redirect", status } }
  }
  const json = jsonOf(response)
  if (status < 200 || status >= 300) {
    return {
      ok: false,
      failure: {
        kind: "refused",
        status,
        error: shortText(stringField(json, "error"), mask),
        description: shortText(stringField(json, "error_description"), mask),
      },
    }
  }
  const token = stringField(json, "access_token")
  if (json === null || token === null) {
    return { ok: false, failure: { kind: "invalid" } }
  }
  const tokenType = stringField(json, "token_type")
  if (tokenType !== null && tokenType.toLowerCase() !== "bearer") {
    return {
      ok: false,
      failure: { kind: "token-type", tokenType: mask(tokenType) },
    }
  }
  return { ok: true, token, expiresIn: expiresInOf(json) }
}

/** Asks the token URL for a new access token. */
async function requestToken(
  secret: OAuth2Secret,
  options: TokenOptions
): Promise<Granted> {
  const form = new URLSearchParams({ grant_type: "client_credentials" })
  if (secret.scope !== null) form.set("scope", secret.scope)
  const headers = new Headers({
    accept: "application/json",
    "content-type": "application/x-www-form-urlencoded",
  })
  if (secret.clientAuth === "basic") {
    headers.set("authorization", `Basic ${clientBasicValue(secret)}`)
  } else {
    form.set("client_id", secret.clientId)
    form.set("client_secret", secret.clientSecret)
  }
  const mask = createMasker(
    [
      { label: null, text: secret.clientSecret },
      { label: null, text: clientBasicValue(secret) },
    ],
    "credential"
  )
  // `send` follows no redirect.
  const sent = await send(
    {
      method: "POST",
      url: secret.tokenUrl,
      headers,
      body: form.toString(),
      unverified: options.unverified,
    },
    {
      fetch: options.fetch,
      timeoutMs: TOKEN_TIMEOUT_MS,
      maxBodyBytes: MAX_TOKEN_RESPONSE_BYTES,
    }
  )
  if (!sent.ok) {
    return {
      ok: false,
      failure: { kind: "unreachable", detail: mask(sent.failure) },
    }
  }
  return grantedOf(sent.response, mask)
}

/** Drops the tokens that have expired. */
function dropExpired(now: number): void {
  for (const [key, cached] of tokens) {
    if (cached.expiresAt <= now) tokens.delete(key)
  }
}

async function requestAndKeep(
  key: string,
  secret: OAuth2Secret,
  options: TokenOptions
): Promise<TokenResult> {
  const now = clockOf(options)
  try {
    const granted = await requestToken(secret, options)
    if (!granted.ok) return granted
    dropExpired(now())
    tokens.set(key, {
      token: granted.token,
      expiresAt: now() + keptFor(granted.expiresIn),
    })
    return { ok: true, token: granted.token }
  } finally {
    pending.delete(key)
  }
}

/**
 * `secret`'s access token: the kept one while it is valid, else a new one.
 * `fresh` forgets the kept one first, after the API refused it.
 */
export function accessToken(
  secret: OAuth2Secret,
  options: TokenOptions,
  fresh = false
): Promise<TokenResult> {
  const key = cacheKeyOf(secret)
  if (fresh) tokens.delete(key)
  const cached = tokens.get(key)
  if (cached !== undefined && cached.expiresAt > clockOf(options)()) {
    return Promise.resolve({ ok: true, token: cached.token })
  }
  const asking = pending.get(key)
  if (asking !== undefined) return asking
  const request = requestAndKeep(key, secret, options)
  pending.set(key, request)
  return request
}

export type ApplicationResult =
  | { ok: true; application: CredentialApplication }
  | { ok: false; failure: TokenFailure }

/**
 * How `secret`, saved as `name`, goes into a request now: as it is, or, for
 * `oauth2`, with its access token (a new one when `fresh`).
 */
export async function credentialApplication(
  secret: ApiCredentialSecret,
  name: string,
  options: TokenOptions,
  fresh = false
): Promise<ApplicationResult> {
  if (secret.kind !== "oauth2") {
    return { ok: true, application: applicationOf(secret, name) }
  }
  const token = await accessToken(secret, options, fresh)
  if (!token.ok) return token
  return {
    ok: true,
    application: oauth2Application(secret, token.token, name),
  }
}

function refusedDetail(failure: Extract<TokenFailure, { kind: "refused" }>) {
  const said = [failure.error, failure.description].filter(
    (text) => text !== null
  )
  if (said.length === 0) return `${failure.status}`
  return `${failure.status}: ${said.join(" - ")}`
}

/** Why `name`'s token couldn't be had, for an agent. */
export function tokenFailureText(failure: TokenFailure, name: string): string {
  if (failure.kind === "unreachable") {
    return `Couldn't get ${name}'s access token: ${failure.detail}`
  }
  if (failure.kind === "redirect") {
    return `${name}'s token URL answered a redirect (${failure.status}), which isn't followed: its owner must write the final token URL on /me/apis`
  }
  if (failure.kind === "refused") {
    return `${name}'s token URL refused the client credentials (${refusedDetail(failure)})`
  }
  if (failure.kind === "invalid") {
    return `${name}'s token URL answered without an access_token`
  }
  return `${name}'s token URL gave a ${failure.tokenType} token; only bearer tokens can be sent`
}

/** Why the token couldn't be had, in the owner's words. */
export function tokenFailureMessage(failure: TokenFailure): string {
  if (failure.kind === "unreachable") {
    return `No se pudo pedir el token de acceso: ${failure.detail}`
  }
  if (failure.kind === "redirect") {
    return `La URL del token redirige a otra (${failure.status}) y no se siguen redirecciones: escribe la dirección final`
  }
  if (failure.kind === "refused") {
    return `La URL del token rechazó el client (${refusedDetail(failure)})`
  }
  if (failure.kind === "invalid") {
    return "La URL del token no devolvió un access_token"
  }
  return `La URL del token dio un token ${failure.tokenType}: solo se pueden enviar tokens bearer`
}
