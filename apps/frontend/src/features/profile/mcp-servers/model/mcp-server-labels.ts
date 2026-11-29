import type { DataTableStatus } from "@/components/shared/data-display/data-table/data-table-cell-content"
import type { StatusDotTone } from "@/components/shared/data-display/status/status-dot"
import type {
  McpServerItem,
  McpServerStatus,
} from "@/features/profile/mcp-servers/model/types"

const STATUS_LABELS: Record<McpServerStatus, string> = {
  stopped: "Parado",
  starting: "Arrancando",
  running: "En marcha",
  failed: "Falló",
  unknown: "Desconocido",
}

const STATUS_TONES: Record<McpServerStatus, StatusDotTone> = {
  stopped: "border",
  starting: "primary",
  running: "foreground",
  failed: "destructive",
  unknown: "muted",
}

export function statusLabel(status: McpServerStatus): string {
  return STATUS_LABELS[status]
}

export function statusTone(status: McpServerStatus): StatusDotTone {
  return STATUS_TONES[status]
}

/** The status as a data-table cell, with why it failed or when it starts. */
export function statusOf(server: McpServerItem): DataTableStatus {
  const { status, failure } = server.state
  return {
    tone: STATUS_TONES[status],
    label: STATUS_LABELS[status],
    title: statusTitle(status, failure),
    pulse: status === "starting",
  }
}

function statusTitle(
  status: McpServerStatus,
  failure: string | null
): string | undefined {
  if (failure !== null) return failure
  if (status === "stopped") return "Arranca en su próximo uso"
  return undefined
}

/** Who else uses the server, for its card. */
export function sharingLabel(server: McpServerItem): string {
  if (server.organizations.length === 0) return "Solo tú"
  return server.organizations
    .map((organization) => organization.name)
    .join(", ")
}

/** How many tools it listed when it started, once it has. */
export function toolCountLabel(server: McpServerItem): string | null {
  const count = server.state.toolCount
  if (count === null) return null
  if (count === 1) return "1 herramienta"
  return `${count} herramientas`
}
