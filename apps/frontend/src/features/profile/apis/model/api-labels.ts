import type { DataTableStatus } from "@/components/shared/data-display/data-table/data-table-cell-content"
import type { StatusDotTone } from "@/components/shared/data-display/status/status-dot"
import type { OpenApiStatus } from "@/features/openapi/manage"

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
