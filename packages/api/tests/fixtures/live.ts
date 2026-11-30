import type {
  LiveChange,
  LiveNotifier,
  LiveTarget,
} from "#v1/live/notifier/notifier"

/**
 * The notifier the preload binds for every test: it records what handlers
 * publish and answers `audience` from `audienceResult`, without touching the
 * fake database. Call `resetLive()` in `beforeEach` where it's asserted.
 */
export const liveCalls: {
  audience: LiveTarget[][]
  published: LiveChange[]
} = { audience: [], published: [] }

let audienceResult: string[] = []

/** A copy of `change` whose users, an iterable, are read once into a list. */
function snapshot(change: LiveChange): LiveChange {
  if (!change.users) return { ...change }
  return { ...change, users: [...change.users] }
}

export const recordingLiveNotifier: LiveNotifier = {
  async audience(targets) {
    liveCalls.audience.push(targets)
    return audienceResult
  },
  publish(change) {
    liveCalls.published.push(snapshot(change))
  },
}

/** What `audience` answers until the next reset. */
export function setLiveAudience(users: string[]): void {
  audienceResult = users
}

export function resetLive(): void {
  liveCalls.audience = []
  liveCalls.published = []
  audienceResult = []
}
