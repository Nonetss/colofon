import { audienceLabel } from "@/features/profile/notices/model/notice-labels"
import { noticeQuote } from "@/features/profile/notices/model/notice-state"
import { formatRelativeDay, formatTime } from "@/lib/format/date-time"

// How the chat names a conversation, sums up its latest message and picks
// what the reply box answers.

/** What the title and preview need of a message. */
export interface ChatMessage {
  id: string
  kind: "notice" | "reply" | "withdrawal"
  mine: boolean
  sender: { name: string }
  message: string
  refersTo: { message: string } | null
  organization: { name: string } | null
  resource: {
    kind: "ssh_server" | "ssh_group" | "api" | "repository"
    name: string
  } | null
  wholeOrganization: boolean
  recipients: readonly { name: string }[]
}

/**
 * Who a conversation is with: «Para toda la organización Acme» or «Para
 * Ana, Luis · Acme» when the user started it, its sender's name otherwise.
 */
export function conversationTitle(messages: readonly ChatMessage[]): string {
  const [first] = messages
  if (first === undefined) return ""
  if (!first.mine) return first.sender.name
  const names = first.recipients.map((each) => each.name).join(", ")
  return `Para ${audienceLabel(first, names)}`
}

/** The latest message's first line, after «Tú:» or its sender's name. */
export function conversationPreview(messages: readonly ChatMessage[]): string {
  const last = messages.at(-1)
  if (last === undefined) return ""
  const author = authorOf(last)
  if (last.kind === "withdrawal") return `${author} retiró el aviso`
  const [firstLine = ""] = last.message.split("\n")
  return `${author}: ${firstLine}`
}

/**
 * The messages the user can answer: addressed to them, not withdrawals.
 */
export function answerable<T extends ChatMessage>(messages: readonly T[]): T[] {
  return messages.filter((each) => !each.mine && each.kind !== "withdrawal")
}

/**
 * What the reply box answers: the one the user picked while it is still
 * answerable, else the latest answerable message; null when none is.
 */
export function replyTarget<T extends ChatMessage>(
  messages: readonly T[],
  pickedId: string | null
): T | null {
  const candidates = answerable(messages)
  const picked = candidates.find((each) => each.id === pickedId)
  if (picked !== undefined) return picked
  return candidates.at(-1) ?? null
}

/**
 * The quote a message opens with when what it answers isn't above it: the
 * conversation's first message being a reply or withdrawal.
 */
export function openingQuote(
  message: ChatMessage,
  isFirst: boolean
): string | null {
  if (!isFirst || message.kind === "notice") return null
  if (message.kind === "withdrawal") {
    return `Retiró el aviso ${noticeQuote(message.refersTo)}`
  }
  return `Respuesta a ${noticeQuote(message.refersTo)}`
}

function authorOf(message: ChatMessage): string {
  if (message.mine) return "Tú"
  return message.sender.name
}

/** When a conversation was last active, short: the time today, else the day. */
export function listTime(iso: string, now: Date): string {
  if (new Date(iso).toDateString() === now.toDateString()) {
    return formatTime(iso)
  }
  return formatRelativeDay(iso)
}

/** A run of conversations last active in the same stretch of time. */
export interface RecencyGroup<T> {
  heading: string
  items: T[]
}

const DAY_MS = 24 * 60 * 60 * 1000

/** «Hoy», «Ayer», «Esta semana» or «Anteriores», by local day. */
export function recencyHeading(iso: string, now: Date): string {
  const day = new Date(iso)
  day.setHours(0, 0, 0, 0)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const days = Math.round((today.getTime() - day.getTime()) / DAY_MS)
  if (days <= 0) return "Hoy"
  if (days === 1) return "Ayer"
  if (days < 7) return "Esta semana"
  return "Anteriores"
}

/**
 * Groups a most-recent-first list under its recency headings, keeping the
 * order.
 */
export function groupByRecency<T>(
  items: readonly T[],
  dateOf: (item: T) => string,
  now: Date
): RecencyGroup<T>[] {
  const groups: RecencyGroup<T>[] = []
  for (const item of items) {
    const heading = recencyHeading(dateOf(item), now)
    const last = groups.at(-1)
    if (last !== undefined && last.heading === heading) {
      last.items.push(item)
      continue
    }
    groups.push({ heading, items: [item] })
  }
  return groups
}
