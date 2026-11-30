// Conversations among a user's notices: a notice and every reply and
// withdrawal that refers back to it, as far as the user sent or received
// them. Built in memory from the light rows of the user's history, since a
// notice stores only what it refers to.

/** What grouping needs of a notice the user sent or received. */
export interface ThreadNotice {
  id: string
  refersToId: string | null
  createdAt: Date
}

/** One conversation: its first message, latest activity and messages. */
export interface Thread {
  rootId: string
  lastActivityAt: Date
  /** Its notices, oldest first. */
  noticeIds: string[]
}

/**
 * The conversations among `notices`, the most recently active first. A
 * notice belongs to the conversation of the first message its
 * `refersToId` chain reaches among `notices`: a parent outside them (left
 * the history, or never seen by the user) ends the chain there.
 */
export function groupThreads(notices: readonly ThreadNotice[]): Thread[] {
  const byId = new Map(notices.map((each) => [each.id, each]))
  const members = new Map<string, ThreadNotice[]>()
  for (const each of byId.values()) {
    const rootId = rootOf(each, byId)
    const group = members.get(rootId)
    if (group === undefined) {
      members.set(rootId, [each])
      continue
    }
    group.push(each)
  }
  const threads = [...members].map(([rootId, group]) => {
    const ordered = group.toSorted(byOldest)
    const latest = ordered.at(-1)
    return {
      rootId,
      lastActivityAt: latestDate(latest),
      noticeIds: ordered.map((each) => each.id),
    }
  })
  return threads.toSorted(byLatestActivity)
}

/**
 * The page after `cursor` (the latest activity and first message of the
 * previous page's last conversation), and whether more follow.
 */
export function pageThreads(
  threads: readonly Thread[],
  cursor: { timestamp: Date; id: string } | undefined,
  limit: number
): { page: Thread[]; hasMore: boolean } {
  const after = threads.filter((thread) => isAfter(thread, cursor))
  return { page: after.slice(0, limit), hasMore: after.length > limit }
}

function rootOf(
  notice: ThreadNotice,
  byId: ReadonlyMap<string, ThreadNotice>
): string {
  const seen = new Set<string>([notice.id])
  let current = notice
  while (current.refersToId !== null) {
    const parent = byId.get(current.refersToId)
    if (parent === undefined || seen.has(parent.id)) break
    seen.add(parent.id)
    current = parent
  }
  return current.id
}

function latestDate(notice: ThreadNotice | undefined): Date {
  if (notice === undefined) return new Date(0)
  return notice.createdAt
}

function byOldest(a: ThreadNotice, b: ThreadNotice): number {
  const byDate = a.createdAt.getTime() - b.createdAt.getTime()
  if (byDate !== 0) return byDate
  return a.id.localeCompare(b.id)
}

function byLatestActivity(a: Thread, b: Thread): number {
  const byDate = b.lastActivityAt.getTime() - a.lastActivityAt.getTime()
  if (byDate !== 0) return byDate
  return b.rootId.localeCompare(a.rootId)
}

function isAfter(
  thread: Thread,
  cursor: { timestamp: Date; id: string } | undefined
): boolean {
  if (cursor === undefined) return true
  const time = thread.lastActivityAt.getTime()
  const cursorTime = cursor.timestamp.getTime()
  if (time !== cursorTime) return time < cursorTime
  return thread.rootId.localeCompare(cursor.id) < 0
}
