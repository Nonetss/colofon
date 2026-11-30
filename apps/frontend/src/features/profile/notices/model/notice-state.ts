// Where a notice stands for one recipient: received by one of their agents,
// still able to arrive, or expired before any agent took it.

export type NoticeState = "received" | "pending" | "missed"

export const NOTICE_STATE_LABELS = {
  received: "Recibido",
  pending: "Pendiente",
  missed: "No llegó",
} satisfies Record<NoticeState, string>

/**
 * A recipient's state: `received` once an agent took it, `pending` while it
 * hasn't expired, `missed` from its expiry on.
 */
export function noticeState(
  takenAt: string | null,
  expiresAt: string,
  now: Date
): NoticeState {
  if (takenAt !== null) return "received"
  if (new Date(expiresAt).getTime() > now.getTime()) return "pending"
  return "missed"
}

/** Whether a notice can no longer reach anyone who hasn't received it. */
export function isExpired(expiresAt: string, now: Date): boolean {
  return new Date(expiresAt).getTime() <= now.getTime()
}
