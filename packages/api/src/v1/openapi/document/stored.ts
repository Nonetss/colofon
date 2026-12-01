import { type OpenApi, openApiDocument } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import { errors } from "#errors"
import {
  credentialApplication,
  tokenFailureMessage,
} from "#v1/openapi/credential/oauth2"
import type { ApiCredentialSecret } from "#v1/openapi/credential/secret"
import type { Tx } from "#v1/openapi/credential/stored"
import { documentTags } from "#v1/openapi/document/operations"
import {
  type DownloadOptions,
  type DownloadResult,
  downloadDocument,
  effectiveBaseUrl,
  type ReadDocument,
  readDocument,
  sameOrigin,
  storableText,
} from "#v1/openapi/document/read"
import { MAX_DOCUMENT_BYTES, type openApiInput } from "#v1/openapi/input"
import type { UpdateInput } from "#v1/openapi/store/apis"

// An API's document as a save or a refresh stores it: downloaded from its
// URL (with the credential only when it stays on the API's origin) or
// written here, read before anything is stored, and the base URL, the
// certificate choice and the read tags that follow from it.

export const TOO_LARGE = "El documento ocupa más de 10 MB"

export const NOT_DOWNLOADED =
  "Esta API no tiene URL de la que descargar el documento: edítalo"

export const DOWNLOADED =
  "El documento de esta API se descarga de su URL: no hay uno escrito aquí"

export const NO_SOURCE = "Da la URL del documento OpenAPI o el documento"

export const NO_BASE_URL =
  "El documento no declara ningún servidor: escribe la URL base de la API"

export const NO_ABSOLUTE_SERVER =
  "El documento no declara ningún servidor con la dirección completa: escribe la URL base de la API"

/**
 * The credential the download carries: only to the API's own origin, and
 * only when that origin is known before reading the document.
 */
export function downloadCredential(
  specUrl: string,
  knownBaseUrl: string | null,
  secret: ApiCredentialSecret | null
): ApiCredentialSecret | null {
  if (secret === null || knownBaseUrl === null) return null
  if (!sameOrigin(specUrl, knownBaseUrl)) return null
  return secret
}

export type Fetched =
  | { ok: true; read: ReadDocument }
  | { ok: false; message: string }

/** Why a download was refused, with a hint when the credential stayed home. */
export function refusalOf(
  message: string,
  status: number | null,
  credentialHeld: boolean
): string {
  if (!credentialHeld || (status !== 401 && status !== 403)) return message
  return `${message}. Si el documento necesita la credencial, escribe la URL base de la API: la credencial solo se envía a su mismo origen`
}

export type DocumentSource = {
  specUrl: string
  knownBaseUrl: string | null
  secret: ApiCredentialSecret | null
  name: string
  /** Whether the API accepts a certificate that can't be verified. */
  unverified: boolean
}

/** Downloads the document carrying `secret`, its token new when `fresh`. */
async function downloadWith(
  source: DocumentSource,
  secret: ApiCredentialSecret,
  options: DownloadOptions,
  fresh: boolean
): Promise<DownloadResult> {
  const applied = await credentialApplication(
    secret,
    source.name,
    { fetch: options.fetch, unverified: source.unverified },
    fresh
  )
  if (!applied.ok) {
    return {
      ok: false,
      message: tokenFailureMessage(applied.failure),
      status: null,
    }
  }
  return await downloadDocument(source.specUrl, applied.application, {
    ...options,
    unverified: source.unverified,
  })
}

/**
 * The download, carrying `secret` when given; an `oauth2` token refused
 * with a 401 is asked for again once.
 */
async function downloaded(
  source: DocumentSource,
  secret: ApiCredentialSecret | null,
  options: DownloadOptions
): Promise<DownloadResult> {
  if (secret === null) {
    return await downloadDocument(source.specUrl, null, {
      ...options,
      unverified: source.unverified,
    })
  }
  const first = await downloadWith(source, secret, options, false)
  if (first.ok || first.status !== 401 || secret.kind !== "oauth2") {
    return first
  }
  return await downloadWith(source, secret, options, true)
}

/** Downloads and reads the document at `source.specUrl`. */
export async function fetchDocument(
  source: DocumentSource,
  options: DownloadOptions
): Promise<Fetched> {
  const secret = downloadCredential(
    source.specUrl,
    source.knownBaseUrl,
    source.secret
  )
  const result = await downloaded(source, secret, options)
  if (!result.ok) {
    const held = source.secret !== null && secret === null
    return {
      ok: false,
      message: refusalOf(result.message, result.status, held),
    }
  }
  return readDocument(result.text, source.specUrl)
}

/** The read document, or a refusal saying why it couldn't be stored. */
export function storedDocument(
  fetched: Fetched,
  baseUrl: string | null,
  noServer: string = NO_BASE_URL
) {
  if (!fetched.ok) throw errors.BAD_REQUEST({ message: fetched.message })
  if (baseUrl === null && fetched.read.serverUrl === null) {
    throw errors.BAD_REQUEST({ message: noServer })
  }
  return fetched.read
}

/** A written document as stored: the text, and what reading it gives. */
export function writtenDocument(document: string, baseUrl: string | null) {
  if (Buffer.byteLength(document) > MAX_DOCUMENT_BYTES) {
    throw errors.BAD_REQUEST({ message: TOO_LARGE })
  }
  const text = storableText(document)
  const read = storedDocument(
    readDocument(text, null),
    baseUrl,
    NO_ABSOLUTE_SERVER
  )
  return { read, text }
}

export function documentColumns(read: ReadDocument) {
  return {
    document: read.document,
    title: read.title,
    version: read.version,
    serverUrl: read.serverUrl,
    operationCount: read.operationCount,
    fetchedAt: new Date(),
    fetchError: null,
    fetchErrorAt: null,
  }
}

/** The base URL an update leaves. */
export function baseUrlAfter(
  update: string | null | undefined,
  current: OpenApi
): string | null {
  if (update !== undefined) return update
  return current.baseUrl
}

/** Whether the API accepts an unverified certificate after an update. */
export function selfSignedAfter(
  update: boolean | undefined,
  current: OpenApi
): boolean {
  if (update !== undefined) return update
  return current.allowSelfSigned
}

/**
 * What an update writes of the document: the API's columns, and its written
 * text: kept as it is, removed, or replaced.
 */
export type DocumentChange = {
  columns: Partial<
    ReturnType<typeof documentColumns> & { specUrl: string | null }
  >
  text: { kind: "keep" } | { kind: "remove" } | { kind: "write"; text: string }
}

/**
 * The document an update writes: a new one when one was written or the spec
 * URL changed, else none, after checking the API still has a base URL.
 */
export async function documentAfter(
  input: UpdateInput,
  current: OpenApi,
  secret: ApiCredentialSecret | null,
  options: DownloadOptions
): Promise<DocumentChange> {
  const baseUrl = baseUrlAfter(input.baseUrl, current)
  if (input.document !== undefined) {
    const written = writtenDocument(input.document, baseUrl)
    return {
      columns: { ...documentColumns(written.read), specUrl: null },
      text: { kind: "write", text: written.text },
    }
  }
  const specUrl = input.specUrl
  if (specUrl === undefined || specUrl === current.specUrl) {
    if (baseUrl === null && current.serverUrl === null) {
      throw errors.BAD_REQUEST({ message: NO_BASE_URL })
    }
    return { columns: {}, text: { kind: "keep" } }
  }
  const fetched = await fetchDocument(
    {
      specUrl,
      knownBaseUrl: effectiveBaseUrl({ baseUrl, serverUrl: current.serverUrl }),
      secret,
      name: current.name,
      unverified: selfSignedAfter(input.allowSelfSigned, current),
    },
    options
  )
  return {
    columns: {
      ...documentColumns(storedDocument(fetched, baseUrl)),
      specUrl,
    },
    text: { kind: "remove" },
  }
}

/** Writes `change` to the written text of the API `apiId` inside `tx`. */
export async function writeText(
  tx: Tx,
  apiId: string,
  change: DocumentChange["text"]
): Promise<void> {
  if (change.kind === "keep") return
  if (change.kind === "remove") {
    await tx.delete(openApiDocument).where(eq(openApiDocument.apiId, apiId))
    return
  }
  await tx
    .insert(openApiDocument)
    .values({ apiId, text: change.text })
    .onConflictDoUpdate({
      target: openApiDocument.apiId,
      set: { text: change.text, updatedAt: new Date() },
    })
}

/**
 * What a refresh writes: the new document with the read tags it still has,
 * or the failure beside the old.
 */
export function refreshedColumns(fetched: Fetched, current: OpenApi) {
  if (!fetched.ok) {
    return { fetchError: fetched.message, fetchErrorAt: new Date() }
  }
  if (current.baseUrl === null && fetched.read.serverUrl === null) {
    return { fetchError: NO_BASE_URL, fetchErrorAt: new Date() }
  }
  return {
    ...documentColumns(fetched.read),
    readTags: keptReadTags(current.readTags, fetched.read.document),
  }
}

/** Refuses `readTags` that no operation of `document` has. */
export function checkedReadTags(
  readTags: string[],
  document: ReadDocument["document"]
): string[] {
  const known = documentTags(document)
  const unknown = readTags.filter((tag) => !known.includes(tag))
  if (unknown.length === 0) return readTags
  throw errors.BAD_REQUEST({
    message: `El documento no tiene ninguna operación con la etiqueta ${unknown.join(", ")}`,
  })
}

/** The read tags of `current` that `document` still has. */
export function keptReadTags(
  current: string[],
  document: ReadDocument["document"]
): string[] {
  const known = documentTags(document)
  return current.filter((tag) => known.includes(tag))
}

/**
 * The read tags an update writes: the written ones, checked against the
 * document the API ends with; else, with a new document, the stored ones it
 * still has; else none.
 */
export function readTagsAfter(
  input: UpdateInput,
  current: OpenApi,
  document: ReadDocument["document"] | undefined
) {
  const endDocument = document ?? current.document
  if (input.readTags !== undefined) {
    return { readTags: checkedReadTags(input.readTags, endDocument) }
  }
  if (document === undefined) return {}
  return { readTags: keptReadTags(current.readTags, document) }
}

/** A new API's document: the written one, or the one at its URL. */
export async function newDocument(
  input: z.infer<typeof openApiInput.create>,
  options: DownloadOptions
) {
  if (input.document !== undefined) {
    const written = writtenDocument(input.document, input.baseUrl)
    return { ...written, specUrl: null }
  }
  const specUrl = input.specUrl
  if (specUrl === undefined) {
    throw errors.BAD_REQUEST({ message: NO_SOURCE })
  }
  const fetched = await fetchDocument(
    {
      specUrl,
      knownBaseUrl: input.baseUrl,
      secret: input.credential,
      name: input.name,
      unverified: input.allowSelfSigned,
    },
    options
  )
  return {
    read: storedDocument(fetched, input.baseUrl),
    text: null,
    specUrl,
  }
}
