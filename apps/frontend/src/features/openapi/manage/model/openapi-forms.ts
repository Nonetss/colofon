import type {
  OpenApiClientAuth,
  OpenApiCreateInput,
  OpenApiCredentialKind,
  OpenApiCredentialPlace,
  OpenApiItem,
  OpenApiUpdateInput,
} from "@/features/openapi/manage/model/types"

// The state of the API form and what it sends. Each API has its own
// credential, written in the same form: its token, value, password or
// client secret is write-only, so an edited API starts with it empty, which means "keep the
// stored one", because the API never sends it. The document comes from a URL
// or is written in the form; a written one stays untouched (`null`) until the
// user types or loads one. An edit sends only what changed, so saving the
// description doesn't download or rewrite the document.

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const NAME_PROBLEM =
  "Usa minúsculas, números y guiones, empezando por letra o número"
const HEADER_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const PARAM_PATTERN = /^[^\s&=#]+$/
const SCOPE_PATTERN = /^[\x21\x23-\x5b\x5d-\x7e]+( [\x21\x23-\x5b\x5d-\x7e]+)*$/

/** No credential, or one of the kinds. */
export type CredentialChoice = "none" | OpenApiCredentialKind

export const CREDENTIAL_OPTIONS: { value: CredentialChoice; label: string }[] =
  [
    { value: "none", label: "Sin autenticación" },
    { value: "bearer", label: "Token (Authorization: Bearer)" },
    { value: "header", label: "Cabecera con la key" },
    { value: "query", label: "Parámetro de la URL" },
    { value: "basic", label: "Usuario y contraseña (Basic)" },
    { value: "custom", label: "Varias cabeceras y parámetros" },
    { value: "oauth2", label: "OAuth2 (client credentials)" },
  ]

export const CLIENT_AUTH_OPTIONS: {
  value: OpenApiClientAuth
  label: string
}[] = [
  { value: "body", label: "En el cuerpo" },
  { value: "basic", label: "Basic" },
]

export type PartLocation = "header" | "query"

export const PART_LOCATION_OPTIONS: { value: PartLocation; label: string }[] = [
  { value: "header", label: "Cabecera" },
  { value: "query", label: "Parámetro" },
]

export function isPartLocation(value: string): value is PartLocation {
  return value === "header" || value === "query"
}

/**
 * One row of a "custom" key: where it goes and its write-only value, with
 * a key that identifies the row while it is edited.
 */
export interface PartFormValues {
  key: string
  location: PartLocation
  name: string
  value: string
}

export const MAX_PARTS = 10

export function emptyPart(): PartFormValues {
  return { key: crypto.randomUUID(), location: "header", name: "", value: "" }
}

export function isCredentialChoice(value: string): value is CredentialChoice {
  return CREDENTIAL_OPTIONS.some((option) => option.value === value)
}

/** Where the document comes from. */
export type DocumentSource = "url" | "document"

export const SOURCE_OPTIONS: { value: DocumentSource; label: string }[] = [
  { value: "url", label: "URL" },
  { value: "document", label: "Documento propio" },
]

const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024

export interface ApiFormValues {
  name: string
  description: string
  source: DocumentSource
  specUrl: string
  /** The written document; `null` while the stored one is left as it is. */
  document: string | null
  baseUrl: string
  credentialKind: CredentialChoice
  token: string
  headerName: string
  paramName: string
  value: string
  username: string
  password: string
  parts: PartFormValues[]
  tokenUrl: string
  clientId: string
  clientSecret: string
  scope: string
  clientAuth: OpenApiClientAuth
  allowWrite: boolean
  allowSelfSigned: boolean
  /** The read tags, comma-separated as typed. */
  readTags: string
  organizationIds: string[]
}

export function emptyApiForm(): ApiFormValues {
  return {
    name: "",
    description: "",
    source: "url",
    specUrl: "",
    document: null,
    baseUrl: "",
    credentialKind: "none",
    token: "",
    headerName: "",
    paramName: "",
    value: "",
    username: "",
    password: "",
    parts: [emptyPart()],
    tokenUrl: "",
    clientId: "",
    clientSecret: "",
    scope: "",
    clientAuth: "body",
    allowWrite: false,
    allowSelfSigned: false,
    readTags: "",
    organizationIds: [],
  }
}

function credentialKindOf(api: OpenApiItem): CredentialChoice {
  if (api.credential === null) return "none"
  return api.credential.kind
}

/** The stored parts as rows with empty values, or one empty row. */
function storedPartRows(api: OpenApiItem): PartFormValues[] {
  const parts = api.credential?.parts
  if (parts === null || parts === undefined || parts.length === 0) {
    return [emptyPart()]
  }
  return parts.map((part) => ({
    key: crypto.randomUUID(),
    location: part.location,
    name: part.name,
    value: "",
  }))
}

function clientAuthOf(api: OpenApiItem): OpenApiClientAuth {
  const clientAuth = api.credential?.clientAuth
  if (clientAuth === null || clientAuth === undefined) return "body"
  return clientAuth
}

function sourceOf(api: OpenApiItem): DocumentSource {
  if (api.specUrl === null) return "document"
  return "url"
}

export function apiFormFrom(api: OpenApiItem): ApiFormValues {
  return {
    ...emptyApiForm(),
    name: api.name,
    description: api.description ?? "",
    source: sourceOf(api),
    specUrl: api.specUrl ?? "",
    baseUrl: api.baseUrl ?? "",
    credentialKind: credentialKindOf(api),
    headerName: api.credential?.headerName ?? "",
    paramName: api.credential?.paramName ?? "",
    username: api.credential?.username ?? "",
    parts: storedPartRows(api),
    tokenUrl: api.credential?.tokenUrl ?? "",
    clientId: api.credential?.clientId ?? "",
    scope: api.credential?.scope ?? "",
    clientAuth: clientAuthOf(api),
    allowWrite: api.allowWrite,
    allowSelfSigned: api.allowSelfSigned,
    readTags: api.readTags.join(", "),
    organizationIds: api.organizations.map((each) => each.id),
  }
}

function orNull(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === "") return null
  return trimmed
}

/**
 * The document's server an edited API is calling because it has no base URL
 * of its own, or `null`: the field is empty and must still say where.
 */
export function documentServerOf(api: OpenApiItem | null): string | null {
  if (api === null || api.baseUrl !== null) return null
  return api.effectiveBaseUrl
}

/** Whether `value` is an absolute http(s) URL. */
export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Whether the form must carry the whole token, value, password or client
 * secret: a new credential, a changed kind, a stored one that can't be
 * decrypted, or a new token URL (the stored client secret is never sent to
 * another one).
 */
export function needsSecret(
  api: OpenApiItem | null,
  values: ApiFormValues
): boolean {
  if (values.credentialKind === "none") return false
  if (api === null || api.credential === null) return true
  if (api.status === "credential-unreadable") return true
  if (api.credential.kind !== values.credentialKind) return true
  if (values.credentialKind !== "oauth2") return false
  return values.tokenUrl.trim() !== api.credential.tokenUrl
}

export type ApiProblems = Partial<
  Record<
    | "name"
    | "specUrl"
    | "document"
    | "baseUrl"
    | "token"
    | "headerName"
    | "paramName"
    | "value"
    | "username"
    | "password"
    | "parts"
    | "tokenUrl"
    | "clientId"
    | "clientSecret"
    | "scope"
    | "readTags",
    string
  >
>

/** The tags typed, trimmed, without empty ones. */
export function readTagsOf(text: string): string[] {
  return text
    .split(",")
    .map((tag) => tag.trim())
    .filter((tag) => tag !== "")
}

/** `tags` as the comma-separated text the input holds. */
export function readTagsText(tags: string[]): string {
  return tags.join(", ")
}

function readTagsProblem(text: string): string | undefined {
  const tags = readTagsOf(text)
  if (new Set(tags).size !== tags.length) return "Hay etiquetas repetidas"
  if (tags.length > 20) return "Como mucho 20 etiquetas"
  return undefined
}

function partKey(part: { location: PartLocation; name: string }): string {
  if (part.location === "header") return `header:${part.name.toLowerCase()}`
  return `query:${part.name}`
}

/** The stored places of a "custom" key, by part key. */
function storedPartKeys(api: OpenApiItem | null): Set<string> {
  const parts = api?.credential?.parts
  if (parts === null || parts === undefined) return new Set()
  return new Set(parts.map(partKey))
}

function partNameProblem(part: PartFormValues): string | null {
  const name = part.name.trim()
  if (part.location === "header" && !HEADER_PATTERN.test(name)) {
    return "escribe el nombre de la cabecera, como X-Api-Key"
  }
  if (part.location === "query" && !PARAM_PATTERN.test(name)) {
    return "escribe el nombre del parámetro, sin espacios, & = ni #"
  }
  return null
}

/**
 * The first problem of a "custom" key's rows, naming the row: a bad name,
 * a repeated place, or a missing value where none is stored for it (or all
 * of them, when `allValues`).
 */
function partsProblem(
  api: OpenApiItem | null,
  parts: PartFormValues[],
  allValues: boolean
): string | undefined {
  if (parts.length === 0) return "Añade al menos una cabecera o parámetro"
  if (parts.length > MAX_PARTS) return "Como mucho 10 cabeceras y parámetros"
  const stored = storedPartKeys(api)
  const seen = new Set<string>()
  for (const [index, part] of parts.entries()) {
    const row = `Fila ${index + 1}`
    const nameProblem = partNameProblem(part)
    if (nameProblem !== null) return `${row}: ${nameProblem}`
    const key = partKey({ location: part.location, name: part.name.trim() })
    if (seen.has(key)) return `${row}: ya hay otra con ese nombre`
    seen.add(key)
    const keepsStored = !allValues && stored.has(key)
    if (part.value === "" && !keepsStored) return `${row}: escribe su valor`
  }
  return undefined
}

/** The secret part typed for the chosen kind. */
function secretText(values: ApiFormValues): string {
  if (values.credentialKind === "bearer") return values.token
  if (values.credentialKind === "basic") return values.password
  if (values.credentialKind === "oauth2") return values.clientSecret
  return values.value
}

function secretProblem(values: ApiFormValues): ApiProblems {
  if (values.credentialKind === "custom") return {}
  if (values.credentialKind === "none" || secretText(values) !== "") return {}
  if (values.credentialKind === "bearer") return { token: "Escribe el token" }
  if (values.credentialKind === "basic") {
    return { password: "Escribe la contraseña" }
  }
  if (values.credentialKind === "oauth2") {
    return { clientSecret: "Escribe el client secret" }
  }
  return { value: "Escribe la key" }
}

function baseUrlProblem(value: string): string | undefined {
  const baseUrl = value.trim()
  if (baseUrl === "") return undefined
  if (!isHttpUrl(baseUrl)) {
    return "Escribe una dirección http:// o https:// completa"
  }
  if (baseUrl.includes("?") || baseUrl.includes("#")) {
    return "La URL base no puede tener ? ni #"
  }
  return undefined
}

/**
 * A written document's problem: missing for a new API or one that came from
 * a URL, emptied, or too large. Whether it is OpenAPI is the server's say.
 */
function documentProblem(
  api: OpenApiItem | null,
  document: string | null
): string | undefined {
  const stored = api !== null && api.specUrl === null
  if (document === null && stored) return undefined
  if (document === null || document.trim() === "") {
    return "Pega o carga el documento"
  }
  if (new TextEncoder().encode(document).length > MAX_DOCUMENT_BYTES) {
    return "El documento ocupa más de 50 MB"
  }
  return undefined
}

function sourceProblems(
  api: OpenApiItem | null,
  values: ApiFormValues
): ApiProblems {
  if (values.source === "document") {
    const document = documentProblem(api, values.document)
    if (document === undefined) return {}
    return { document }
  }
  if (isHttpUrl(values.specUrl)) return {}
  return { specUrl: "Escribe la dirección http:// o https:// del documento" }
}

/** The problems of an OAuth2 client's fields, the secret aside. */
function oauth2Problems(values: ApiFormValues): ApiProblems {
  const problems: ApiProblems = {}
  if (!isHttpUrl(values.tokenUrl)) {
    problems.tokenUrl = "Escribe la dirección http:// o https:// del token"
  }
  if (values.clientId.trim() === "") problems.clientId = "Escribe el client id"
  const scope = values.scope.trim()
  if (scope !== "" && !SCOPE_PATTERN.test(scope)) {
    problems.scope =
      "Escribe los scopes separados por un espacio, sin comillas ni \\"
  }
  return problems
}

export function apiFormProblems(
  api: OpenApiItem | null,
  values: ApiFormValues
): ApiProblems {
  const problems: ApiProblems = {}
  if (!NAME_PATTERN.test(values.name.trim())) problems.name = NAME_PROBLEM
  Object.assign(problems, sourceProblems(api, values))
  const baseUrl = baseUrlProblem(values.baseUrl)
  if (baseUrl !== undefined) problems.baseUrl = baseUrl
  const kind = values.credentialKind
  if (kind === "header" && !HEADER_PATTERN.test(values.headerName.trim())) {
    problems.headerName = "Escribe el nombre de la cabecera, como X-Api-Key"
  }
  if (kind === "query" && !PARAM_PATTERN.test(values.paramName.trim())) {
    problems.paramName =
      "Escribe el nombre del parámetro, sin espacios, & = ni #"
  }
  if (kind === "basic" && !/^[^:]+$/.test(values.username.trim())) {
    problems.username = "Escribe el usuario, sin dos puntos"
  }
  if (kind === "custom") {
    const parts = partsProblem(api, values.parts, needsSecret(api, values))
    if (parts !== undefined) problems.parts = parts
  }
  if (kind === "oauth2") Object.assign(problems, oauth2Problems(values))
  const readTags = readTagsProblem(values.readTags)
  if (readTags !== undefined) problems.readTags = readTags
  if (!needsSecret(api, values)) return problems
  return { ...problems, ...secretProblem(values) }
}

/** The whole credential as typed, or `null` for none. */
function credentialOf(values: ApiFormValues): OpenApiCreateInput["credential"] {
  const kind = values.credentialKind
  if (kind === "none") return null
  if (kind === "bearer") return { kind, token: values.token }
  if (kind === "header") {
    return { kind, headerName: values.headerName.trim(), value: values.value }
  }
  if (kind === "query") {
    return { kind, paramName: values.paramName.trim(), value: values.value }
  }
  if (kind === "oauth2") {
    return {
      kind,
      tokenUrl: values.tokenUrl.trim(),
      clientId: values.clientId.trim(),
      clientSecret: values.clientSecret,
      scope: orNull(values.scope),
      clientAuth: values.clientAuth,
    }
  }
  if (kind === "custom") {
    return {
      kind,
      parts: values.parts.map((part) => ({
        location: part.location,
        name: part.name.trim(),
        value: part.value,
      })),
    }
  }
  return { kind, username: values.username.trim(), password: values.password }
}

/** Every row, with its value only where one was typed. */
function partsUpdate(parts: PartFormValues[]) {
  return parts.map((part) => ({
    location: part.location,
    name: part.name.trim(),
    value: typed(part.value),
  }))
}

/** Whether the rows name the same places, in order, as `stored`. */
function sameParts(
  parts: PartFormValues[],
  stored: { location: PartLocation; name: string }[] | null
): boolean {
  if (stored === null || stored.length !== parts.length) return false
  return parts.every(
    (part, index) =>
      part.location === stored[index]?.location &&
      part.name.trim() === stored[index]?.name
  )
}

/** The one source a new API sends. */
function sourceInput(values: ApiFormValues) {
  if (values.source === "url") return { specUrl: values.specUrl.trim() }
  return { document: values.document ?? "" }
}

export function apiCreateInput(values: ApiFormValues): OpenApiCreateInput {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    ...sourceInput(values),
    baseUrl: orNull(values.baseUrl),
    credential: credentialOf(values),
    allowWrite: values.allowWrite,
    allowSelfSigned: values.allowSelfSigned,
    readTags: readTagsOf(values.readTags),
  }
}

/** A typed secret part, or nothing to keep the stored one. */
function typed(value: string): string | undefined {
  if (value === "") return undefined
  return value
}

/** A plain part when it changed, or nothing to keep it. */
function changed(value: string, stored: string | null): string | undefined {
  const trimmed = value.trim()
  if (trimmed === (stored ?? "")) return undefined
  return trimmed
}

/** What an edit changes of the document: a new URL or a written text. */
function sourceUpdate(api: OpenApiItem, values: ApiFormValues) {
  if (values.source === "document") {
    if (values.document === null) return {}
    return { document: values.document }
  }
  const specUrl = values.specUrl.trim()
  if (specUrl === api.specUrl) return {}
  return { specUrl }
}

/** The scope when it changed, `null` when emptied, or nothing to keep it. */
function scopeChange(
  value: string,
  stored: string | null
): string | null | undefined {
  const scope = orNull(value)
  if (scope === stored) return undefined
  return scope
}

/** What an edit changes of an OAuth2 client; `undefined` keeps it. */
function oauth2Update(
  stored: OpenApiCredentialPlace,
  values: ApiFormValues
): OpenApiUpdateInput["credential"] {
  const tokenUrl = changed(values.tokenUrl, stored.tokenUrl)
  const clientId = changed(values.clientId, stored.clientId)
  const clientSecret = typed(values.clientSecret)
  const scope = scopeChange(values.scope, stored.scope)
  const clientAuth = clientAuthChange(values.clientAuth, stored.clientAuth)
  const fields = [tokenUrl, clientId, clientSecret, scope, clientAuth]
  if (fields.every((field) => field === undefined)) return undefined
  return { kind: "oauth2", tokenUrl, clientId, clientSecret, scope, clientAuth }
}

function clientAuthChange(
  value: OpenApiClientAuth,
  stored: OpenApiClientAuth | null
): OpenApiClientAuth | undefined {
  if (value === stored) return undefined
  return value
}

/** What an edit changes of the credential; `undefined` keeps it as is. */
function credentialUpdate(
  api: OpenApiItem,
  values: ApiFormValues
): OpenApiUpdateInput["credential"] {
  const stored = api.credential
  if (values.credentialKind === "none") {
    if (stored === null) return undefined
    return null
  }
  if (stored === null || needsSecret(api, values)) return credentialOf(values)
  if (values.credentialKind === "oauth2") return oauth2Update(stored, values)
  if (values.credentialKind === "custom") {
    const typedAny = values.parts.some((part) => part.value !== "")
    if (!typedAny && sameParts(values.parts, stored.parts)) return undefined
    return { kind: "custom", parts: partsUpdate(values.parts) }
  }
  if (values.credentialKind === "bearer") {
    const token = typed(values.token)
    if (token === undefined) return undefined
    return { kind: "bearer", token }
  }
  if (values.credentialKind === "header") {
    const headerName = changed(values.headerName, stored.headerName)
    const value = typed(values.value)
    if (headerName === undefined && value === undefined) return undefined
    return { kind: "header", headerName, value }
  }
  if (values.credentialKind === "query") {
    const paramName = changed(values.paramName, stored.paramName)
    const value = typed(values.value)
    if (paramName === undefined && value === undefined) return undefined
    return { kind: "query", paramName, value }
  }
  const username = changed(values.username, stored.username)
  const password = typed(values.password)
  if (username === undefined && password === undefined) return undefined
  return { kind: "basic", username, password }
}

export function apiUpdateInput(
  api: OpenApiItem,
  values: ApiFormValues
): OpenApiUpdateInput {
  const input: OpenApiUpdateInput = {
    id: api.id,
    name: values.name.trim(),
    description: orNull(values.description),
  }
  Object.assign(input, sourceUpdate(api, values))
  const baseUrl = orNull(values.baseUrl)
  if (baseUrl !== api.baseUrl) input.baseUrl = baseUrl
  const credential = credentialUpdate(api, values)
  if (credential !== undefined) input.credential = credential
  if (values.allowWrite !== api.allowWrite) input.allowWrite = values.allowWrite
  if (values.allowSelfSigned !== api.allowSelfSigned) {
    input.allowSelfSigned = values.allowSelfSigned
  }
  const readTags = readTagsOf(values.readTags)
  if (readTagsText(readTags) !== readTagsText(api.readTags)) {
    input.readTags = readTags
  }
  return input
}
