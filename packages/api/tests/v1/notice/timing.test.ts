import { describe, expect, test } from "bun:test"
import { expectErrorCode } from "#tests/fixtures/errors"
import { noticeTiming } from "#v1/notice/timing"

const now = new Date("2026-11-30T16:00:00.000Z")
const HOUR = 60 * 60 * 1000

function at(hours: number): string {
  return new Date(now.getTime() + hours * HOUR).toISOString()
}

/** `noticeTiming`'s refusal, as a rejected promise for `expectErrorCode`. */
async function timingOf(input: Parameters<typeof noticeTiming>[0]) {
  return noticeTiming(input, now)
}

describe("noticeTiming", () => {
  test("without a window, expires after its lifetime", () => {
    expect(noticeTiming({ expiresInHours: 24 }, now)).toEqual({
      startsAt: null,
      endsAt: null,
      expiresAt: new Date(at(24)),
    })
  })

  test("a window's end is the expiry, whatever the lifetime", () => {
    expect(
      noticeTiming({ startsAt: at(2), endsAt: at(3), expiresInHours: 24 }, now)
    ).toEqual({
      startsAt: new Date(at(2)),
      endsAt: new Date(at(3)),
      expiresAt: new Date(at(3)),
    })
  })

  test("a start alone keeps the lifetime", () => {
    expect(noticeTiming({ startsAt: at(2), expiresInHours: 24 }, now)).toEqual({
      startsAt: new Date(at(2)),
      endsAt: null,
      expiresAt: new Date(at(24)),
    })
  })

  test("an end not ahead is BAD_REQUEST", async () => {
    await expectErrorCode(
      timingOf({ endsAt: now.toISOString(), expiresInHours: 24 }),
      "BAD_REQUEST"
    )
  })

  test("an end beyond 168 hours is BAD_REQUEST", async () => {
    await expectErrorCode(
      timingOf({ endsAt: at(169), expiresInHours: 24 }),
      "BAD_REQUEST"
    )
  })

  test("a start not before the end is BAD_REQUEST", async () => {
    await expectErrorCode(
      timingOf({ startsAt: at(3), endsAt: at(3), expiresInHours: 24 }),
      "BAD_REQUEST"
    )
  })

  test("a start alone after the expiry is BAD_REQUEST", async () => {
    await expectErrorCode(
      timingOf({ startsAt: at(30), expiresInHours: 24 }),
      "BAD_REQUEST"
    )
  })
})
