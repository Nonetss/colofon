import { describe, expect, test } from "bun:test"
import {
  groupThreads,
  pageThreads,
  type ThreadNotice,
} from "#v1/notice/conversations/threads"

const HOUR = 60 * 60 * 1000
const START = new Date("2026-11-20T10:00:00.000Z")

function at(hours: number): Date {
  return new Date(START.getTime() + hours * HOUR)
}

function row(
  id: string,
  hours: number,
  refersToId: string | null = null
): ThreadNotice {
  return { id, refersToId, createdAt: at(hours) }
}

describe("groupThreads", () => {
  test("a notice, its reply and a reply to the reply are one conversation, oldest first", () => {
    const threads = groupThreads([
      row("reply-2", 3, "reply-1"),
      row("notice", 0),
      row("reply-1", 1, "notice"),
    ])

    expect(threads).toEqual([
      {
        rootId: "notice",
        lastActivityAt: at(3),
        noticeIds: ["notice", "reply-1", "reply-2"],
      },
    ])
  })

  test("a withdrawal joins the notice it withdraws", () => {
    const threads = groupThreads([
      row("notice", 0),
      row("withdrawal", 2, "notice"),
    ])

    expect(threads.map((thread) => thread.noticeIds)).toEqual([
      ["notice", "withdrawal"],
    ])
  })

  test("the most recently active conversation comes first", () => {
    const threads = groupThreads([
      row("old", 0),
      row("new", 5),
      row("late-reply", 9, "old"),
    ])

    expect(threads.map((thread) => thread.rootId)).toEqual(["old", "new"])
  })

  test("a reply whose notice left the history starts its own conversation", () => {
    const threads = groupThreads([row("orphan", 4, "purged")])

    expect(threads).toEqual([
      { rootId: "orphan", lastActivityAt: at(4), noticeIds: ["orphan"] },
    ])
  })

  test("a notice listed twice (sent to oneself) counts once", () => {
    const threads = groupThreads([row("self", 1), row("self", 1)])

    expect(threads.map((thread) => thread.noticeIds)).toEqual([["self"]])
  })

  test("a reference loop ends instead of spinning", () => {
    const threads = groupThreads([row("a", 1, "b"), row("b", 2, "a")])

    expect(threads.flatMap((thread) => thread.noticeIds).toSorted()).toEqual([
      "a",
      "b",
    ])
  })
})

describe("pageThreads", () => {
  const threads = groupThreads([row("c", 3), row("b", 2), row("a", 1)])

  test("the first page, and whether more follow", () => {
    const { page, hasMore } = pageThreads(threads, undefined, 2)

    expect(page.map((thread) => thread.rootId)).toEqual(["c", "b"])
    expect(hasMore).toBe(true)
  })

  test("the page after a cursor", () => {
    const { page, hasMore } = pageThreads(
      threads,
      { timestamp: at(2), id: "b" },
      2
    )

    expect(page.map((thread) => thread.rootId)).toEqual(["a"])
    expect(hasMore).toBe(false)
  })

  test("ties on the latest activity order by first message, after the cursor", () => {
    const tied = groupThreads([row("x", 1), row("y", 1)])

    expect(tied.map((thread) => thread.rootId)).toEqual(["y", "x"])
    expect(
      pageThreads(tied, { timestamp: at(1), id: "y" }, 5).page.map(
        (thread) => thread.rootId
      )
    ).toEqual(["x"])
  })
})
