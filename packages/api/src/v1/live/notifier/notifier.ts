import { logger } from "@nonete/logger"
import { publishLiveChange } from "#v1/live/events"
import { type LiveTarget, liveAudience } from "#v1/live/notifier/audience"
import type { LiveTopic } from "#v1/live/output"

export type { LiveTarget } from "#v1/live/notifier/audience"

/** One change to push: to these users, and to everyone who sees these targets. */
export type LiveChange = {
  users?: Iterable<string>
  targets?: LiveTarget[]
  topics: LiveTopic[]
}

/**
 * What handlers and stores call to push a change to the open pages of
 * everyone it reaches. Neither method ever throws: a change is stored before
 * it is published, and failing to tell someone must not fail or undo it.
 */
export interface LiveNotifier {
  /**
   * Everyone who sees `targets` now, for a change that may take that away
   * (a delete, a share, a member leaving): read it before the write and pass
   * it as `users` afterwards. An empty list when it can't be read.
   */
  audience(targets: LiveTarget[]): Promise<string[]>
  /** Publishes `change` in the background, logging a failure. */
  publish(change: LiveChange): void
}

export type LiveNotifierDeps = {
  audience: (targets: LiveTarget[]) => Promise<string[]>
  send: (userIds: Iterable<string>, topics: LiveTopic[]) => Promise<void>
  log: (error: unknown, message: string) => void
}

/** A notifier over `deps`; the running app's uses the database and memory. */
export function createLiveNotifier(deps: LiveNotifierDeps): LiveNotifier {
  const audience = async (targets: LiveTarget[]) => {
    if (targets.length === 0) return []
    try {
      return await deps.audience(targets)
    } catch (error) {
      deps.log(error, "live audience query failed")
      return []
    }
  }
  return {
    audience,
    publish(change) {
      const run = async () => {
        const users = new Set(change.users)
        for (const id of await audience(change.targets ?? [])) users.add(id)
        if (users.size === 0) return
        await deps.send(users, change.topics)
      }
      run().catch((error: unknown) => deps.log(error, "live publish failed"))
    },
  }
}

const defaultNotifier = createLiveNotifier({
  audience: liveAudience,
  send: publishLiveChange,
  log: (error, message) => logger.warn({ err: error }, message),
})

let bound: LiveNotifier | null = null

/** The notifier in use: the one bound by `bindLiveNotifier`, or the app's. */
export function liveNotifier(): LiveNotifier {
  if (bound) return bound
  return defaultNotifier
}

/**
 * Replaces the notifier, for the unit tests: their preload binds a recording
 * one, so handler tests don't spend the fake database's queued results on
 * audience queries. `null` restores the app's.
 */
export function bindLiveNotifier(notifier: LiveNotifier | null): void {
  bound = notifier
}
