// Where a notice stands for one recipient: received by one of their agents,
// still able to arrive, withdrawn by its sender before it arrived, or
// expired before any agent took it.

export type NoticeState = "received" | "pending" | "withdrawn" | "missed"

export const NOTICE_STATE_LABELS = {
  received: "Recibido",
  pending: "Pendiente",
  withdrawn: "Retirado",
  missed: "No llegó",
} satisfies Record<NoticeState, string>

/** What a recipient's state depends on. */
export interface NoticeDelivery {
  takenAt: string | null
  expiresAt: string
  withdrawnAt: string | null
}

/**
 * A recipient's state: `received` once an agent took it (even if it was
 * withdrawn later), `withdrawn` if its sender withdrew it first, `pending`
 * while it hasn't expired, `missed` from its expiry on.
 */
export function noticeState(delivery: NoticeDelivery, now: Date): NoticeState {
  if (delivery.takenAt !== null) return "received"
  if (delivery.withdrawnAt !== null) return "withdrawn"
  if (!isExpired(delivery.expiresAt, now)) return "pending"
  return "missed"
}

/** Whether a notice can no longer reach anyone who hasn't received it. */
export function isExpired(expiresAt: string, now: Date): boolean {
  return new Date(expiresAt).getTime() <= now.getTime()
}

/** How much of a notice a reply or withdrawal quotes. */
const QUOTE_LENGTH = 80

/**
 * The beginning of the notice a reply or withdrawal refers to, in «»: its
 * first line, cut short; a phrase once it left the history.
 */
export function noticeQuote(referred: { message: string } | null): string {
  if (referred === null) return "un aviso que ya no está en el historial"
  const [firstLine = ""] = referred.message.split("\n")
  if (firstLine.length <= QUOTE_LENGTH) return `«${firstLine}»`
  return `«${firstLine.slice(0, QUOTE_LENGTH).trimEnd()}…»`
}
