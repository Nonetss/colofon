import type {
  OpenApiCreateInput,
  OpenApiCredentialKind,
  OpenApiItem,
  OpenApiUpdateInput,
} from "@/features/openapi/manage/model/types"

// The state of the API form and what it sends. Each API has its own
// credential, written in the same form: its token, value or password is
// write-only, so an edited API starts with it empty, which means "keep the
// stored one", because the API never sends it. An edit sends only what
// changed, so saving the description doesn't download the document again.

const NAME_PATTERN = /^[a-z0-9][a-z0-9-]*$/
const NAME_PROBLEM =
  "Usa minúsculas, números y guiones, empezando por letra o número"
const HEADER_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/
const PARAM_PATTERN = /^[^\s&=#]+$/

/** No credential, or one of the kinds. */
export type CredentialChoice = "none" | OpenApiCredentialKind

export const CREDENTIAL_OPTIONS: { value: CredentialChoice; label: string }[] =
  [
    { value: "none", label: "Sin autenticación" },
    { value: "bearer", label: "Token (Authorization: Bearer)" },
    { value: "header", label: "Cabecera con la key" },
    { value: "query", label: "Parámetro de la URL" },
    { value: "basic", label: "Usuario y contraseña (Basic)" },
  ]

export function isCredentialChoice(value: string): value is CredentialChoice {
  return CREDENTIAL_OPTIONS.some((option) => option.value === value)
}

export interface ApiFormValues {
  name: string
  description: string
  specUrl: string
  baseUrl: string
  credentialKind: CredentialChoice
  token: string
  headerName: string
  paramName: string
  value: string
  username: string
  password: string
  allowWrite: boolean
  organizationIds: string[]
}

export function emptyApiForm(): ApiFormValues {
  return {
    name: "",
    description: "",
    specUrl: "",
    baseUrl: "",
    credentialKind: "none",
    token: "",
    headerName: "",
    paramName: "",
    value: "",
    username: "",
    password: "",
    allowWrite: false,
    organizationIds: [],
  }
}

function credentialKindOf(api: OpenApiItem): CredentialChoice {
  if (api.credential === null) return "none"
  return api.credential.kind
}

export function apiFormFrom(api: OpenApiItem): ApiFormValues {
  return {
    ...emptyApiForm(),
    name: api.name,
    description: api.description ?? "",
    specUrl: api.specUrl,
    baseUrl: api.baseUrl ?? "",
    credentialKind: credentialKindOf(api),
    headerName: api.credential?.headerName ?? "",
    paramName: api.credential?.paramName ?? "",
    username: api.credential?.username ?? "",
    allowWrite: api.allowWrite,
    organizationIds: api.organizations.map((each) => each.id),
  }
}

function orNull(value: string): string | null {
  const trimmed = value.trim()
  if (trimmed === "") return null
  return trimmed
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
 * Whether the form must carry the whole token, value or password: a new
 * credential, a changed kind, or a stored one that can't be decrypted.
 */
export function needsSecret(
  api: OpenApiItem | null,
  values: ApiFormValues
): boolean {
  if (values.credentialKind === "none") return false
  if (api === null || api.credential === null) return true
  if (api.status === "credential-unreadable") return true
  return api.credential.kind !== values.credentialKind
}

export type ApiProblems = Partial<
  Record<
    | "name"
    | "specUrl"
    | "baseUrl"
    | "token"
    | "headerName"
    | "paramName"
    | "value"
    | "username"
    | "password",
    string
  >
>

/** The secret part typed for the chosen kind. */
function secretText(values: ApiFormValues): string {
  if (values.credentialKind === "bearer") return values.token
  if (values.credentialKind === "basic") return values.password
  return values.value
}

function secretProblem(values: ApiFormValues): ApiProblems {
  if (values.credentialKind === "none" || secretText(values) !== "") return {}
  if (values.credentialKind === "bearer") return { token: "Escribe el token" }
  if (values.credentialKind === "basic") {
    return { password: "Escribe la contraseña" }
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

export function apiFormProblems(
  api: OpenApiItem | null,
  values: ApiFormValues
): ApiProblems {
  const problems: ApiProblems = {}
  if (!NAME_PATTERN.test(values.name.trim())) problems.name = NAME_PROBLEM
  if (!isHttpUrl(values.specUrl)) {
    problems.specUrl = "Escribe la dirección http:// o https:// del documento"
  }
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
  return { kind, username: values.username.trim(), password: values.password }
}

export function apiCreateInput(values: ApiFormValues): OpenApiCreateInput {
  return {
    name: values.name.trim(),
    description: orNull(values.description),
    specUrl: values.specUrl.trim(),
    baseUrl: orNull(values.baseUrl),
    credential: credentialOf(values),
    allowWrite: values.allowWrite,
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
  const specUrl = values.specUrl.trim()
  if (specUrl !== api.specUrl) input.specUrl = specUrl
  const baseUrl = orNull(values.baseUrl)
  if (baseUrl !== api.baseUrl) input.baseUrl = baseUrl
  const credential = credentialUpdate(api, values)
  if (credential !== undefined) input.credential = credential
  if (values.allowWrite !== api.allowWrite) input.allowWrite = values.allowWrite
  return input
}
