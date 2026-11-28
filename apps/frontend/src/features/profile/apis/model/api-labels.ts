import type { DataTableStatus } from "@/components/shared/data-display/data-table-cell-content"
import type { StatusDotTone } from "@/components/shared/data-display/status-dot"
import type {
  OpenApiCredentialKind,
  OpenApiCredentialPlace,
  OpenApiStatus,
} from "@/features/openapi/manage"
import { formatRelativeDay } from "@/lib/format"

const STATUS_LABELS = {
  usable: "Disponible",
  "credential-unreadable": "Key ilegible",
} satisfies Record<OpenApiStatus, string>

const STATUS_TITLES = {
  usable: "Los agentes pueden llamar a sus operaciones",
  "credential-unreadable":
    "Su API key no se puede descifrar: vuelve a escribirla al editarla",
} satisfies Record<OpenApiStatus, string>

const STATUS_TONES = {
  usable: "foreground",
  "credential-unreadable": "destructive",
} satisfies Record<OpenApiStatus, StatusDotTone>

/** Whether an API can be called, as a status cell. */
export function apiStatus(status: OpenApiStatus): DataTableStatus {
  return {
    tone: STATUS_TONES[status],
    label: STATUS_LABELS[status],
    title: STATUS_TITLES[status],
  }
}

/** Usable APIs first, then the rest by how they fail. */
export const STATUS_ORDER = {
  usable: 0,
  "credential-unreadable": 1,
} satisfies Record<OpenApiStatus, number>

export function lastUseLabel(lastUsedAt: string | null): string {
  if (lastUsedAt === null) return "Sin usar"
  return formatRelativeDay(lastUsedAt)
}

/** The document's title and version, or a dash without a title. */
export function documentLabel(api: {
  title: string | null
  version: string | null
}): string {
  if (api.title === null) return "—"
  if (api.version === null) return api.title
  return `${api.title} ${api.version}`
}

export function methodsLabel(allowWrite: boolean): string {
  if (allowWrite) return "Todos"
  return "Solo lectura"
}

const KIND_LABELS = {
  bearer: "Token",
  header: "Cabecera",
  query: "Parámetro",
  basic: "Basic",
} satisfies Record<OpenApiCredentialKind, string>

/** Where an API's key goes: its kind, and the header, parameter or user. */
export function credentialPlaceLabel(
  credential: OpenApiCredentialPlace | null
): string {
  if (credential === null) return "Sin autenticación"
  const kind = KIND_LABELS[credential.kind]
  if (credential.kind === "header" && credential.headerName !== null) {
    return `${kind} ${credential.headerName}`
  }
  if (credential.kind === "query" && credential.paramName !== null) {
    return `${kind} ${credential.paramName}`
  }
  if (credential.kind === "basic" && credential.username !== null) {
    return `${kind} ${credential.username}`
  }
  return kind
}
