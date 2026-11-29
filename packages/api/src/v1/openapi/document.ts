import { upgrade } from "@scalar/openapi-parser"
import { parse as parseYaml } from "yaml"
import type { CredentialApplication } from "#v1/openapi/credential"
import { countOperations } from "#v1/openapi/operations"
import { createMasker } from "#v1/secret/request/mask"
import { type FetchLike, tlsInit } from "#v1/secret/request/send"

// An API's OpenAPI document: downloading it (with the API's credential only
// when it goes to the API's own origin, and then without following
// redirects), reading it as JSON or YAML, dropping what the database can't
// store, upgrading Swagger 2.0 and OpenAPI 3.0 to 3.1, and what the API's row
// keeps of it. References inside the document are left as written;
// `operations.ts` resolves them when an operation is described.

export type DownloadOptions = {
  fetch: FetchLike
  /** Budget for the whole download, body included. */
  timeoutMs: number
  maxBytes: number
  /** Redirects followed when no credential is sent. */
  maxRedirects: number
  /** Don't verify the certificate of the spec URL's own origin. */
  unverified?: boolean
}

export const DEFAULT_DOWNLOAD_OPTIONS: DownloadOptions = {
  fetch: (url, init) => fetch(url, init),
  timeoutMs: 30_000,
  maxBytes: 10 * 1024 * 1024,
  maxRedirects: 5,
}

export type DownloadResult =
  | { ok: true; text: string }
  /** `status` is the answer's when the address answered with an error. */
  | { ok: false; message: string; status: number | null }

/** What an API's row keeps of its document. */
export type ReadDocument = {
  document: Record<string, unknown>
  title: string | null
  version: string | null
  /** The document's first server, resolved; null when it declares none. */
  serverUrl: string | null
  operationCount: number
}

export type ReadResult =
  | { ok: true; read: ReadDocument }
  | { ok: false; message: string }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isTimeout(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  )
}

function isRedirect(status: number): boolean {
  return status >= 300 && status < 400
}

/** `url` with the credential's query parameters, when it sets any. */
function withCredentialQuery(
  url: string,
  credential: CredentialApplication | null
): string {
  if (credential === null || credential.query.length === 0) return url
  const target = new URL(url)
  for (const entry of credential.query) {
    target.searchParams.set(entry.name, entry.value)
  }
  return target.toString()
}

function headersOf(credential: CredentialApplication | null): Headers {
  const headers = new Headers({
    accept: "application/json, application/yaml;q=0.9, */*;q=0.5",
  })
  for (const entry of credential?.headers ?? []) {
    headers.set(entry.name, entry.value)
  }
  return headers
}

class TooLargeError extends Error {}

/** The body of `response` as text, refusing one over `maxBytes`. */
async function readText(response: Response, maxBytes: number) {
  if (response.body === null) return ""
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > maxBytes) {
      await reader.cancel()
      throw new TooLargeError()
    }
    chunks.push(value)
  }
  return new TextDecoder().decode(Buffer.concat(chunks))
}

function megabytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

/** Why a download that threw failed, in the owner's words. */
function failureOf(error: unknown, options: DownloadOptions): string {
  if (error instanceof TooLargeError) {
    return `El documento ocupa más de ${megabytes(options.maxBytes)}`
  }
  if (isTimeout(error)) {
    return `La dirección del documento no respondió en ${Math.round(options.timeoutMs / 1000)} s`
  }
  if (error instanceof Error) {
    return `No se pudo descargar el documento: ${error.message}`
  }
  return "No se pudo descargar el documento"
}

/**
 * Downloads the document at `specUrl`, sending `credential` when given.
 * With a credential no redirect is followed, so it never reaches another
 * address; without one at most `maxRedirects` are.
 */
export async function downloadDocument(
  specUrl: string,
  credential: CredentialApplication | null,
  options: DownloadOptions = DEFAULT_DOWNLOAD_OPTIONS
): Promise<DownloadResult> {
  const signal = AbortSignal.timeout(options.timeoutMs)
  const mask = createMasker(credential?.masked ?? [], "credential")
  let url = withCredentialQuery(specUrl, credential)
  try {
    for (let redirects = 0; ; redirects += 1) {
      const response = await options.fetch(url, {
        method: "GET",
        headers: headersOf(credential),
        redirect: "manual",
        credentials: "omit",
        signal,
        // A redirect to another origin is verified.
        ...tlsInit(options.unverified === true && sameOrigin(url, specUrl)),
      })
      const location = response.headers.get("location")
      if (isRedirect(response.status) && location !== null) {
        if (credential !== null) {
          return {
            ok: false,
            message:
              "La dirección del documento redirige a otra, y con credencial no se siguen redirecciones: usa la dirección final",
            status: response.status,
          }
        }
        if (redirects >= options.maxRedirects) {
          return {
            ok: false,
            message: `La dirección del documento redirige más de ${options.maxRedirects} veces`,
            status: response.status,
          }
        }
        url = new URL(location, url).toString()
        continue
      }
      if (response.status < 200 || response.status >= 300) {
        return {
          ok: false,
          message: `La dirección del documento respondió ${response.status}`,
          status: response.status,
        }
      }
      return { ok: true, text: await readText(response, options.maxBytes) }
    }
  } catch (error) {
    return { ok: false, message: mask(failureOf(error, options)), status: null }
  }
}

/** `text` as JSON, else as YAML, else `null`. */
function parseText(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // Not JSON: try YAML below.
  }
  try {
    return parseYaml(text)
  } catch {
    return null
  }
}

function hasSpecificationKey(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && ("openapi" in value || "swagger" in value)
}

const SCRIPT_BLOCK = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi
const JSON_SCRIPT_TYPE = /\btype\s*=\s*["']?application\/json["']?/i

/**
 * The first `<script type="application/json">` block of an HTML page that
 * holds an OpenAPI or Swagger document, as Scalar's reference pages carry
 * it, or `null`. Script contents aren't entity-encoded, so no HTML parser is
 * needed.
 */
function embeddedDocument(text: string): Record<string, unknown> | null {
  for (const [, attributes, content] of text.matchAll(SCRIPT_BLOCK)) {
    if (attributes === undefined || content === undefined) continue
    if (!JSON_SCRIPT_TYPE.test(attributes)) continue
    try {
      const parsed: unknown = JSON.parse(content)
      if (hasSpecificationKey(parsed)) return parsed
    } catch {
      // Not JSON: try the next block.
    }
  }
  return null
}

/**
 * `text` as PostgreSQL stores it: neither `text` nor `jsonb` takes a null
 * character, nor `jsonb` an unpaired surrogate, and published documents carry
 * them inside descriptions.
 */
export function storableText(text: string): string {
  return text.replaceAll("\u0000", "").toWellFormed()
}

/** `value` with every string in it, keys included, as `storableText`. */
function storable(value: unknown): unknown {
  if (typeof value === "string") return storableText(value)
  if (Array.isArray(value)) return value.map(storable)
  if (isRecord(value)) return storableRecord(value)
  return value
}

function storableRecord(
  record: Record<string, unknown>
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      storableText(key),
      storable(value),
    ])
  )
}

/**
 * The document `text` holds: itself as JSON or YAML, else one embedded in
 * an HTML page; `null` when neither is an object.
 */
function documentIn(text: string): Record<string, unknown> | null {
  const parsed = parseText(text)
  if (hasSpecificationKey(parsed)) return parsed
  const embedded = embeddedDocument(text)
  if (embedded !== null) return embedded
  if (isRecord(parsed)) return parsed
  return null
}

const NOT_OPENAPI =
  "La dirección no tiene un documento OpenAPI (JSON o YAML con `openapi` o `swagger`, o una página que lo lleve dentro)"
const TEXT_NOT_OPENAPI =
  "El texto no es un documento OpenAPI (JSON o YAML con `openapi` o `swagger`)"

/** Why `value` is not a document this platform reads, or `null`. */
function unsupportedReason(
  value: Record<string, unknown>,
  notOpenApi: string
): string | null {
  const openapi = value.openapi
  if (typeof openapi === "string") {
    if (openapi.startsWith("3.")) return null
    return `Versión de OpenAPI no admitida: ${openapi} (se admiten 3.0, 3.1 y Swagger 2.0)`
  }
  const swagger = value.swagger
  if (swagger === "2.0") return null
  if (typeof swagger === "string" || typeof swagger === "number") {
    return `Versión de Swagger no admitida: ${swagger} (se admite 2.0)`
  }
  return notOpenApi
}

function upgraded(value: Record<string, unknown>) {
  try {
    const { specification } = upgrade(value)
    if (isRecord(specification)) return specification
    return null
  } catch {
    return null
  }
}

function stringOf(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value
  return null
}

/** `url` with each `{name}` replaced by its variable's default. */
function withVariableDefaults(url: string, variables: unknown): string {
  if (!isRecord(variables)) return url
  return url.replace(/\{([^}]+)\}/g, (whole, name: string) => {
    const variable = variables[name]
    if (!isRecord(variable)) return whole
    const fallback = variable.default
    if (typeof fallback === "string") return fallback
    return whole
  })
}

/** `url` against `specUrl`; a written document has none to resolve against. */
function resolvedUrl(url: string, specUrl: string | null): URL {
  if (specUrl === null) return new URL(url)
  return new URL(url, specUrl)
}

/** The document's first server as an absolute http(s) URL, or `null`. */
export function serverUrlOf(
  document: Record<string, unknown>,
  specUrl: string | null
): string | null {
  const servers = document.servers
  if (!Array.isArray(servers)) return null
  const [first] = servers
  if (!isRecord(first)) return null
  const url = stringOf(first.url)
  if (url === null) return null
  const filled = withVariableDefaults(url, first.variables)
  try {
    const resolved = resolvedUrl(filled, specUrl)
    if (resolved.protocol !== "http:" && resolved.protocol !== "https:") {
      return null
    }
    resolved.search = ""
    resolved.hash = ""
    return resolved.toString()
  } catch {
    return null
  }
}

function notOpenApiFor(specUrl: string | null): string {
  if (specUrl === null) return TEXT_NOT_OPENAPI
  return NOT_OPENAPI
}

/**
 * Reads a document, upgraded to OpenAPI 3.1: one downloaded from `specUrl`,
 * or, with `null`, one written on the platform.
 */
export function readDocument(text: string, specUrl: string | null): ReadResult {
  const notOpenApi = notOpenApiFor(specUrl)
  const found = documentIn(text)
  if (found === null) return { ok: false, message: notOpenApi }
  const parsed = storableRecord(found)
  const reason = unsupportedReason(parsed, notOpenApi)
  if (reason !== null) return { ok: false, message: reason }
  const document = upgraded(parsed)
  if (document === null) {
    return {
      ok: false,
      message: "El documento OpenAPI no se pudo leer: revisa que sea válido",
    }
  }
  const info: Record<string, unknown> = isRecord(document.info)
    ? document.info
    : {}
  return {
    ok: true,
    read: {
      document,
      title: stringOf(info.title),
      version: stringOf(info.version),
      serverUrl: serverUrlOf(document, specUrl),
      operationCount: countOperations(document),
    },
  }
}

/** Where an API's calls go: its own base URL, else its document's server. */
export function effectiveBaseUrl(api: {
  baseUrl: string | null
  serverUrl: string | null
}): string | null {
  if (api.baseUrl !== null) return api.baseUrl
  return api.serverUrl
}

/** Whether two absolute URLs share scheme, host and port. */
export function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}
