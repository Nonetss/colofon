import { createHash, randomBytes } from "node:crypto"
import type { ApiCallInput } from "#v1/openapi/executor"

// The single-use tickets of `api_upload`: what a later upload may send, and
// for whom. Kept in memory, by the ticket's hash: the backend is a single
// instance, they last minutes and a restart only means asking again.

export const TICKET_TTL_MS = 5 * 60 * 1000

/** How many tickets a user may hold; one more drops the oldest. */
export const MAX_PENDING_TICKETS = 20

/** A call without its body, which arrives with the upload. */
export type UploadInput = Pick<
  ApiCallInput,
  "address" | "operation" | "path" | "query" | "headers"
>

export type UploadTicket = {
  userId: string
  /** So another API saved under the same name can't take the ticket. */
  apiId: string
  input: UploadInput
  expiresAt: number
}

// On `globalThis` so tickets survive `bun --hot` reloads.
declare global {
  var __colofonUploadTickets: Map<string, UploadTicket> | undefined
}

function store(): Map<string, UploadTicket> {
  if (globalThis.__colofonUploadTickets === undefined) {
    globalThis.__colofonUploadTickets = new Map()
  }
  return globalThis.__colofonUploadTickets
}

function hashOf(ticket: string): string {
  return createHash("sha256").update(ticket).digest("hex")
}

/** Drops the expired tickets, and `userId`'s oldest past the limit. */
function makeRoom(userId: string, now: number): void {
  const tickets = store()
  const own: string[] = []
  for (const [key, ticket] of tickets) {
    if (ticket.expiresAt <= now) tickets.delete(key)
    else if (ticket.userId === userId) own.push(key)
  }
  const excess = own.length - MAX_PENDING_TICKETS + 1
  for (const key of own.slice(0, Math.max(excess, 0))) tickets.delete(key)
}

export function issueTicket(
  ticket: Omit<UploadTicket, "expiresAt">,
  now: number = Date.now()
): string {
  makeRoom(ticket.userId, now)
  const value = randomBytes(32).toString("base64url")
  store().set(hashOf(value), { ...ticket, expiresAt: now + TICKET_TTL_MS })
  return value
}

/** The ticket `value` stands for, spent by this call, or `null`. */
export function takeTicket(
  value: string,
  now: number = Date.now()
): UploadTicket | null {
  const key = hashOf(value)
  const ticket = store().get(key)
  if (ticket === undefined) return null
  store().delete(key)
  if (ticket.expiresAt <= now) return null
  return ticket
}

export function clearTickets(): void {
  store().clear()
}
