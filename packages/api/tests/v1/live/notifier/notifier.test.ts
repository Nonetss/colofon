import { describe, expect, mock, test } from "bun:test"
import {
  createLiveNotifier,
  type LiveNotifierDeps,
} from "#v1/live/notifier/notifier"
import type { LiveTopic } from "#v1/live/output"

const group = { kind: "ssh_group", id: "g1", ownerId: "ana" } as const

function deps(overrides: Partial<LiveNotifierDeps> = {}) {
  const sent: { users: string[]; topics: LiveTopic[] }[] = []
  const logged: string[] = []
  const all: LiveNotifierDeps = {
    audience: async () => ["ana", "luis"],
    send: async (users, topics) => {
      sent.push({ users: [...users], topics })
    },
    log: (_error, message) => {
      logged.push(message)
    },
    ...overrides,
  }
  return { all, sent, logged }
}

/** Lets the notifier's background publish run. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe("createLiveNotifier", () => {
  test("publishes to the users given and the targets' audience, once each", async () => {
    const { all, sent } = deps()
    createLiveNotifier(all).publish({
      users: ["marta", "luis"],
      targets: [group],
      topics: ["ssh"],
    })
    await settle()

    expect(sent).toEqual([{ users: ["marta", "luis", "ana"], topics: ["ssh"] }])
  })

  test("publishes nothing when nobody is reached", async () => {
    const { all, sent } = deps()
    createLiveNotifier(all).publish({ users: [], topics: ["notices"] })
    await settle()

    expect(sent).toEqual([])
  })

  test("a failed audience query is logged and publishes to the users given", async () => {
    const { all, sent, logged } = deps({
      audience: mock(async () => {
        throw new Error("db down")
      }),
    })
    const notifier = createLiveNotifier(all)

    expect(await notifier.audience([group])).toEqual([])
    notifier.publish({ users: ["marta"], targets: [group], topics: ["ssh"] })
    await settle()

    expect(sent).toEqual([{ users: ["marta"], topics: ["ssh"] }])
    expect(logged).toEqual([
      "live audience query failed",
      "live audience query failed",
    ])
  })

  test("a failed send is logged, never thrown", async () => {
    const { all, logged } = deps({
      send: async () => {
        throw new Error("boom")
      },
    })
    expect(() =>
      createLiveNotifier(all).publish({ users: ["ana"], topics: ["apis"] })
    ).not.toThrow()
    await settle()

    expect(logged).toEqual(["live publish failed"])
  })

  test("asks no audience for no targets", async () => {
    const audience = mock(async () => ["x"])
    const { all } = deps({ audience })

    expect(await createLiveNotifier(all).audience([])).toEqual([])
    expect(audience).not.toHaveBeenCalled()
  })
})
