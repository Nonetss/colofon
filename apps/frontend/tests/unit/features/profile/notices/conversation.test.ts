import { describe, expect, test } from "bun:test"
import {
  type ChatMessage,
  conversationPreview,
  conversationTitle,
  groupByRecency,
  listTime,
  openingQuote,
  recencyHeading,
  replyTarget,
} from "@/features/profile/notices/model/conversation"
import { formatRelativeDay, formatTime } from "@/lib/format/date-time"

function message(overrides: Partial<ChatMessage>): ChatMessage {
  return {
    id: "m",
    kind: "notice",
    mine: false,
    sender: { name: "Luis" },
    message: "Voy a cambiar el DNS",
    refersTo: null,
    organization: { name: "Acme" },
    resource: null,
    wholeOrganization: true,
    recipients: [],
    ...overrides,
  }
}

describe("conversationTitle", () => {
  test("a received conversation is named after its sender", () => {
    expect(conversationTitle([message({})])).toBe("Luis")
  })

  test("one the user started names its audience", () => {
    expect(conversationTitle([message({ mine: true })])).toBe(
      "Para toda la organización Acme"
    )
    expect(
      conversationTitle([
        message({
          mine: true,
          wholeOrganization: false,
          recipients: [{ name: "Ana" }, { name: "Marta" }],
        }),
      ])
    ).toBe("Para Ana, Marta · Acme")
  })

  test("an empty conversation has no title", () => {
    expect(conversationTitle([])).toBe("")
  })
})

describe("conversationPreview", () => {
  test("the latest message's first line after its author", () => {
    expect(
      conversationPreview([
        message({}),
        message({ id: "r", mine: true, kind: "reply", message: "Ok\nGracias" }),
      ])
    ).toBe("Tú: Ok")
    expect(conversationPreview([message({})])).toBe(
      "Luis: Voy a cambiar el DNS"
    )
  })

  test("a withdrawal is said, not quoted", () => {
    expect(
      conversationPreview([message({ kind: "withdrawal", message: "" })])
    ).toBe("Luis retiró el aviso")
  })
})

describe("replyTarget", () => {
  const own = message({ id: "own", mine: true })
  const first = message({ id: "first" })
  const latest = message({ id: "latest", kind: "reply" })
  const withdrawal = message({ id: "gone", kind: "withdrawal" })

  test("the latest message addressed to the user, skipping withdrawals", () => {
    expect(replyTarget([first, own, latest, withdrawal], null)).toBe(latest)
  })

  test("the one the user picked, while it can be answered", () => {
    expect(replyTarget([first, latest], "first")).toBe(first)
    expect(replyTarget([first, latest], "own")).toBe(latest)
  })

  test("nothing to answer in a conversation of the user's own", () => {
    expect(replyTarget([own], null)).toBeNull()
  })
})

describe("openingQuote", () => {
  test("only a first message that answers something left out", () => {
    const reply = message({ kind: "reply", refersTo: { message: "Hola" } })
    expect(openingQuote(reply, true)).toBe("Respuesta a «Hola»")
    expect(openingQuote(reply, false)).toBeNull()
    expect(openingQuote(message({}), true)).toBeNull()
    expect(
      openingQuote(message({ kind: "withdrawal", refersTo: null }), true)
    ).toBe("Retiró el aviso un aviso que ya no está en el historial")
  })
})

describe("listTime", () => {
  const now = new Date(2026, 10, 30, 21, 0)

  test("the time for today, the day otherwise", () => {
    const today = new Date(2026, 10, 30, 9, 5).toISOString()
    const yesterday = new Date(2026, 10, 29, 9, 5).toISOString()
    expect(listTime(today, now)).toBe(formatTime(today))
    expect(listTime(yesterday, now)).toBe(formatRelativeDay(yesterday))
  })
})

describe("groupByRecency", () => {
  const now = new Date(2026, 10, 30, 21, 0)
  const on = (day: number, hour = 12) => ({
    at: new Date(2026, 10, day, hour).toISOString(),
  })

  test("today, yesterday, this week and older, in order", () => {
    const items = [on(30, 20), on(30, 1), on(29), on(26), on(24), on(10)]
    const groups = groupByRecency(items, (item) => item.at, now)
    expect(groups.map((group) => [group.heading, group.items.length])).toEqual([
      ["Hoy", 2],
      ["Ayer", 1],
      ["Esta semana", 2],
      ["Anteriores", 1],
    ])
  })

  test("a week ago is already older", () => {
    expect(recencyHeading(on(23).at, now)).toBe("Anteriores")
    expect(recencyHeading(on(24).at, now)).toBe("Esta semana")
  })
})
