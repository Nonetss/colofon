import { describe, expect, test } from "bun:test"
import { formatTime } from "@/lib/format/date-time"

const INSTANT = "2026-03-05T10:04:09.000Z"

describe("formatTime", () => {
  test("renders hours and minutes only by default", () => {
    expect(formatTime(INSTANT)).toBe("10:04")
  })

  test("adds the seconds on request", () => {
    expect(formatTime(INSTANT, { includeSeconds: true })).toBe("10:04:09")
  })
})
