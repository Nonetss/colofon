import {
  isExpired,
  NOTICE_STATE_LABELS,
  type NoticeState,
} from "@/features/profile/notices/model/notice-state"
import { formatDateTime } from "@/lib/format/date-time"

// Where a sent notice stands as a whole, and how its row sums up who has
// received it.

export type SentStatus = "active" | "withdrawn" | "expired"

export const SENT_STATUS_LABELS = {
  active: "Vigente",
  withdrawn: "Retirado",
  expired: "Caducado",
} satisfies Record<SentStatus, string>

/** Withdrawn first, then expired, otherwise still able to arrive. */
export function sentStatus(
  notice: { expiresAt: string; withdrawnAt: string | null },
  now: Date
): SentStatus {
  if (notice.withdrawnAt !== null) return "withdrawn"
  if (isExpired(notice.expiresAt, now)) return "expired"
  return "active"
}

/** «Recibido por 2 de 3», or «Recibido por todos» once everyone has it. */
export function receivedSummary(
  recipients: readonly { takenAt: string | null }[]
): string {
  const received = recipients.filter((each) => each.takenAt !== null).length
  if (recipients.length > 1 && received === recipients.length) {
    return "Recibido por todos"
  }
  return `Recibido por ${received} de ${recipients.length}`
}

/** What follows a recipient's name: when it arrived, or why it hasn't. */
export function recipientDetail(
  state: NoticeState,
  takenAt: string | null
): string {
  if (state === "received" && takenAt !== null) {
    return `recibido ${formatDateTime(takenAt)}`
  }
  return NOTICE_STATE_LABELS[state].toLowerCase()
}
