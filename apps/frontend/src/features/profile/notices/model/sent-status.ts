import {
  isExpired,
  NOTICE_STATE_LABELS,
  type NoticeState,
} from "@/features/profile/notices/model/notice-state"
import { formatDateTime } from "@/lib/format/date-time"

// Where a sent notice stands as a whole, and what follows each recipient's
// name.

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
