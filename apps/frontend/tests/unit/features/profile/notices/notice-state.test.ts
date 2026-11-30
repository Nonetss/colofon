import { describe, expect, test } from "bun:test"
import {
  isExpired,
  NOTICE_STATE_LABELS,
  noticeState,
} from "@/features/profile/notices/model/notice-state"

const now = new Date("2026-11-30T10:00:00.000Z")
const tomorrow = "2026-12-01T10:00:00.000Z"
const yesterday = "2026-11-29T10:00:00.000Z"

describe("noticeState", () => {
  test("a taken notice is received, even after it expired", () => {
    expect(noticeState("2026-11-29T09:00:00.000Z", yesterday, now)).toBe(
      "received"
    )
  })

  test("an untaken notice is pending until it expires", () => {
    expect(noticeState(null, tomorrow, now)).toBe("pending")
  })

  test("an untaken notice is missed once expired", () => {
    expect(noticeState(null, yesterday, now)).toBe("missed")
  })

  test("at its exact expiry it is missed", () => {
    expect(noticeState(null, now.toISOString(), now)).toBe("missed")
  })

  test("every state has a Spanish label", () => {
    expect(NOTICE_STATE_LABELS).toEqual({
      received: "Recibido",
      pending: "Pendiente",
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
