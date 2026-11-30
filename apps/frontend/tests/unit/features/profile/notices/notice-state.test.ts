import { describe, expect, test } from "bun:test"
import {
  isExpired,
  NOTICE_STATE_LABELS,
  noticeQuote,
  noticeState,
} from "@/features/profile/notices/model/notice-state"

const now = new Date("2026-11-30T10:00:00.000Z")
const tomorrow = "2026-12-01T10:00:00.000Z"
const yesterday = "2026-11-29T10:00:00.000Z"

function delivery(
  takenAt: string | null,
  expiresAt: string,
  withdrawnAt: string | null = null
) {
  return { takenAt, expiresAt, withdrawnAt }
}

describe("noticeState", () => {
  test("a taken notice is received, even after it expired", () => {
    expect(
      noticeState(delivery("2026-11-29T09:00:00.000Z", yesterday), now)
    ).toBe("received")
  })

  test("a taken notice stays received after it was withdrawn", () => {
    expect(
      noticeState(
        delivery("2026-11-29T09:00:00.000Z", tomorrow, yesterday),
        now
      )
    ).toBe("received")
  })

  test("an untaken notice is pending until it expires", () => {
    expect(noticeState(delivery(null, tomorrow), now)).toBe("pending")
  })

  test("an untaken notice its sender withdrew is withdrawn, expired or not", () => {
    expect(noticeState(delivery(null, tomorrow, yesterday), now)).toBe(
      "withdrawn"
    )
    expect(noticeState(delivery(null, yesterday, yesterday), now)).toBe(
      "withdrawn"
    )
  })

  test("an untaken notice is missed once expired", () => {
    expect(noticeState(delivery(null, yesterday), now)).toBe("missed")
  })

  test("at its exact expiry it is missed", () => {
    expect(noticeState(delivery(null, now.toISOString()), now)).toBe("missed")
  })

  test("every state has a Spanish label", () => {
    expect(NOTICE_STATE_LABELS).toEqual({
      received: "Recibido",
      pending: "Pendiente",
      withdrawn: "Retirado",
      missed: "No llegó",
    })
  })
})

describe("isExpired", () => {
  test("is false before the expiry and true from it on", () => {
    expect(isExpired(tomorrow, now)).toBe(false)
    expect(isExpired(now.toISOString(), now)).toBe(true)
  })
})

describe("noticeQuote", () => {
  test("quotes the first line", () => {
    expect(noticeQuote({ message: "Voy a cambiar el DNS\nA las 10" })).toBe(
      "«Voy a cambiar el DNS»"
    )
  })

  test("cuts a long line at 80 characters", () => {
    expect(noticeQuote({ message: "a".repeat(100) })).toBe(
      `«${"a".repeat(80)}…»`
    )
  })

  test("a notice gone from the history says so", () => {
    expect(noticeQuote(null)).toBe("un aviso que ya no está en el historial")
  })
})
