import { formatDateTime } from "@/lib/format/date-time"

// How the notices page names what a notice is about, how serious it is and
// when it happens.

type ResourceKind = "ssh_server" | "ssh_group" | "api" | "repository"
type Level = "info" | "warning" | "urgent"

const RESOURCE_LABELS = {
  ssh_server: "Servidor",
  ssh_group: "Grupo",
  api: "API",
  repository: "Repositorio",
} satisfies Record<ResourceKind, string>

export const LEVEL_LABELS = {
  info: "Información",
  warning: "Aviso",
  urgent: "Urgente",
} satisfies Record<Level, string>

/** What a notice was sent to or about, in a card's footer. */
export interface NoticePlace {
  organization: { name: string } | null
  resource: { kind: ResourceKind; name: string } | null
  wholeOrganization: boolean
}

/**
 * «Acme · Toda la organización», «Servidor proxmox-1 · Todos los que lo
 * usan», or just the organization or resource for named recipients.
 */
export function placeLabel(notice: NoticePlace): string {
  const place = placeName(notice)
  if (!notice.wholeOrganization) return place
  if (notice.resource !== null) return `${place} · Todos los que lo usan`
  return `${place} · Toda la organización`
}

function placeName(notice: NoticePlace): string {
  if (notice.resource !== null) {
    return `${RESOURCE_LABELS[notice.resource.kind]} ${notice.resource.name}`
  }
  if (notice.organization !== null) return notice.organization.name
  return "Colofón"
}

/** «De 30/11 18:00 a 19:00», «Hasta …», «Desde …»; null without a window. */
export function windowLabel(window: {
  startsAt: string | null
  endsAt: string | null
}): string | null {
  const { startsAt, endsAt } = window
  if (startsAt !== null && endsAt !== null) {
    return `De ${formatDateTime(startsAt)} a ${formatDateTime(endsAt)}`
  }
  if (startsAt !== null) return `Desde ${formatDateTime(startsAt)}`
  if (endsAt !== null) return `Hasta ${formatDateTime(endsAt)}`
  return null
}
