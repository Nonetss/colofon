import { MemoryPublisher } from "@orpc/publisher/memory"
import type { LiveTopic } from "#v1/live/output"

type LiveEvents = {
  [channel: `user:${string}`]: { topics: LiveTopic[] }
}

type LiveEventsState = {
  publisher: MemoryPublisher<LiveEvents>
  /** Aborted on shutdown so open subscriptions end before the HTTP drain. */
  shutdown: AbortController
}

// Kept on globalThis like the cron events, so `bun --hot` doesn't leave the
// handlers that publish and the streams that subscribe on different
// publishers.
declare global {
  var __liveEvents: LiveEventsState | undefined
}

function createState(): LiveEventsState {
  const existing = globalThis.__liveEvents
  if (existing) return existing
  const created: LiveEventsState = {
    // In memory: one backend instance publishes every change and holds every
    // open stream.
    publisher: new MemoryPublisher<LiveEvents>(),
    shutdown: new AbortController(),
  }
  globalThis.__liveEvents = created
  return created
}

const state = createState()

/** Sends `topics` to every open stream of each of `userIds`, once per user. */
export async function publishLiveChange(
  userIds: Iterable<string>,
  topics: LiveTopic[]
): Promise<void> {
  if (topics.length === 0) return
  const users = new Set(userIds)
  await Promise.all(
    [...users].map((userId) =>
      state.publisher.publish(`user:${userId}`, { topics })
    )
  )
}

/**
 * Signal that ends a subscription when the caller goes away or the backend
 * shuts down, whichever comes first.
 */
export function liveEventsSignal(signal: AbortSignal | undefined) {
  if (!signal) return state.shutdown.signal
  return AbortSignal.any([signal, state.shutdown.signal])
}

/**
 * Every change published to `userId` from the moment of the call, none
 * dropped for a slow reader. The iterator throws the abort reason once
 * `signal` aborts.
 */
export function subscribeLiveChanges(userId: string, signal: AbortSignal) {
  return state.publisher.subscribe(`user:${userId}`, {
    signal,
    maxBufferedEvents: Number.POSITIVE_INFINITY,
  })
}

/** Ends every open subscription. Called by the backend's shutdown. */
export function closeLiveEvents(): void {
  state.shutdown.abort()
}
