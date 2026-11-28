import type { SshServerStatus } from "@/features/ssh/manage"

const STATUS_LABELS = {
  usable: "Disponible",
  "no-credential": "Sin credencial: elige una",
  "credential-unavailable": "Su credencial ya no está compartida contigo",
  "credential-unreadable":
    "Su credencial no se puede descifrar: vuelve a guardarla",
} satisfies Record<SshServerStatus, string>

/** Whether commands can run on a server, or why not, in Spanish. */
export function statusLabel(status: SshServerStatus): string {
  return STATUS_LABELS[status]
}

/** Who something of the user's is shared with, or that it is private. */
export function sharingLabel(organizations: { name: string }[]): string {
  if (organizations.length === 0) return "Privado"
  return organizations.map((organization) => organization.name).join(", ")
}

/** Names as a list, or `none` when there are none. */
export function namesLabel(items: { name: string }[], none: string): string {
  if (items.length === 0) return none
  return items.map((item) => item.name).join(", ")
}
