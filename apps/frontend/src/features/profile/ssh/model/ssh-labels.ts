import type { DataTableStatus } from "@/components/shared/data-display/data-table/data-table-cell-content"
import type { StatusDotTone } from "@/components/shared/data-display/status/status-dot"
import type { SshServerStatus } from "@/features/ssh/manage"
import { formatRelativeDay } from "@/lib/format/date-time"

const STATUS_LABELS = {
  usable: "Disponible",
  "no-credential": "Sin credencial",
  "credential-unavailable": "Credencial no disponible",
  "credential-unreadable": "Credencial ilegible",
} satisfies Record<SshServerStatus, string>

const STATUS_TITLES = {
  usable: "Los agentes pueden ejecutar comandos en él",
  "no-credential": "Su credencial se borró: elige otra al editarlo",
  "credential-unavailable":
    "Su credencial ya no está compartida con su propietario",
  "credential-unreadable":
    "Su credencial no se puede descifrar: hay que volver a guardarla",
} satisfies Record<SshServerStatus, string>

const STATUS_TONES = {
  usable: "foreground",
  "no-credential": "destructive",
  "credential-unavailable": "destructive",
  "credential-unreadable": "destructive",
} satisfies Record<SshServerStatus, StatusDotTone>

/** Whether commands can run on a server, as a status cell. */
export function serverStatus(status: SshServerStatus): DataTableStatus {
  return {
    tone: STATUS_TONES[status],
    label: STATUS_LABELS[status],
    title: STATUS_TITLES[status],
  }
}

/** Usable servers first, then the rest by how they fail. */
export const STATUS_ORDER = {
  usable: 0,
  "no-credential": 1,
  "credential-unavailable": 2,
  "credential-unreadable": 3,
} satisfies Record<SshServerStatus, number>

/** `user@host:port`, as `ssh` reads it; without a user, `host:port`. */
export function connectionLabel(
  username: string | null,
  host: string,
  port: number
): string {
  if (username === null) return `${host}:${port}`
  return `${username}@${host}:${port}`
}

export function lastUseLabel(lastUsedAt: string | null): string {
  if (lastUsedAt === null) return "Sin usar"
  return formatRelativeDay(lastUsedAt)
}

export function kindLabel(credential: {
  kind: "password" | "key"
  hasPassphrase: boolean
}): string {
  if (credential.kind === "password") return "Contraseña"
  if (credential.hasPassphrase) return "Clave con frase"
  return "Clave privada"
}
