import { describe, expect, test } from "bun:test"
import {
  receivedSummary,
  recipientDetail,
  sentStatus,
} from "@/features/profile/notices/model/sent-status"
import { formatDateTime } from "@/lib/format/date-time"

const now = new Date("2026-11-30T10:00:00.000Z")
const tomorrow = "2026-12-01T10:00:00.000Z"
const yesterday = "2026-11-29T10:00:00.000Z"

describe("sentStatus", () => {
  test("a notice that can still arrive is active", () => {
    expect(sentStatus({ expiresAt: tomorrow, withdrawnAt: null }, now)).toBe(
      "active"
    )
  })

  test("an expired notice is expired", () => {
    expect(sentStatus({ expiresAt: yesterday, withdrawnAt: null }, now)).toBe(
      "expired"
    )
  })

  test("a withdrawal wins over the expiry", () => {
    expect(
      sentStatus({ expiresAt: yesterday, withdrawnAt: yesterday }, now)
    ).toBe("withdrawn")
  })
})

describe("receivedSummary", () => {
  test("counts who has received it", () => {
    expect(
      receivedSummary([
        { takenAt: yesterday },
        { takenAt: null },
        { takenAt: null },
      ])
    ).toBe("Recibido por 1 de 3")
  })

  test("says everyone once all of several have it", () => {
    expect(
      receivedSummary([{ takenAt: yesterday }, { takenAt: yesterday }])
    ).toBe("Recibido por todos")
  })

  test("a single recipient is counted, not «todos»", () => {
    expect(receivedSummary([{ takenAt: yesterday }])).toBe(
      "Recibido por 1 de 1"
    )
  })
})

describe("recipientDetail", () => {
  test("a received notice says when", () => {
    expect(recipientDetail("received", yesterday)).toBe(
      `recibido ${formatDateTime(yesterday)}`
    )
  })

  test("any other state is its label in lower case", () => {
    expect(recipientDetail("pending", null)).toBe("pendiente")
    expect(recipientDetail("missed", null)).toBe("no llegó")
  })
})
