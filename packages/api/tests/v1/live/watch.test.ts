import { describe, expect, test } from "bun:test"
import { call } from "@orpc/server"
import {
  anonymousContext,
  apiKeyContext,
  userContext,
} from "#tests/fixtures/context"
import { expectErrorCode } from "#tests/fixtures/errors"
import { closeLiveEvents, publishLiveChange } from "#v1/live/events"
import { liveHandler } from "#v1/live/handler"
import { liveRouter } from "#v1/live/router"

describe("live.watch", () => {
  test("sends subscribed first, then the topics published to the caller only", async () => {
    const controller = new AbortController()
    const events = liveHandler.watch({
      context: userContext(),
      signal: controller.signal,
    })

    expect((await events.next()).value).toEqual({ type: "subscribed" })

    await publishLiveChange(["admin-id"], ["ssh"])
    await publishLiveChange(
      ["user-id", "admin-id", "user-id"],
      ["notices", "apis"]
    )

    expect((await events.next()).value).toEqual({
      type: "changed",
      topics: ["notices", "apis"],
    })

    const next = events.next()
    controller.abort()
    expect((await next).done).toBe(true)
  })

  test("publishing nothing sends nothing", async () => {
    const controller = new AbortController()
    const events = liveHandler.watch({
      context: userContext(),
      signal: controller.signal,
    })
    expect((await events.next()).value).toEqual({ type: "subscribed" })

    await publishLiveChange(["user-id"], [])
    await publishLiveChange(["user-id"], ["secrets"])

    expect((await events.next()).value).toEqual({
      type: "changed",
      topics: ["secrets"],
    })
    controller.abort()
  })

  test("refuses a request without a session, and one with an API key", async () => {
    await expectErrorCode(
      call(liveRouter.watch, undefined, { context: anonymousContext() }),
      "UNAUTHORIZED"
    )
    await expectErrorCode(
      call(liveRouter.watch, undefined, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
  })

  // Last: the shutdown abort holds for the rest of the process.
  test("ends open streams on shutdown, and new ones at once", async () => {
    const events = liveHandler.watch({ context: userContext() })
    expect((await events.next()).value).toEqual({ type: "subscribed" })

    const next = events.next()
    closeLiveEvents()
    expect((await next).done).toBe(true)

    const late = liveHandler.watch({ context: userContext() })
    expect((await late.next()).done).toBe(true)
  })
})
