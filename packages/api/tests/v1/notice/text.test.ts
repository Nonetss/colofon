import { describe, expect, test } from "bun:test"
import type { TakenNotice } from "#v1/notice/output"
import { noticesText } from "#v1/notice/text"

function taken(overrides: Partial<TakenNotice> = {}): TakenNotice {
  return {
    id: "notice-1",
    organization: { slug: "acme", name: "Acme" },
    wholeOrganization: true,
    message: "Voy a cambiar el DNS",
    createdAt: "2026-11-30T09:42:17.000Z",
    expiresAt: "2026-12-01T09:42:17.000Z",
    sender: { name: "Ana" },
    ...overrides,
  }
}

describe("noticesText", () => {
  test("opens with the framing line telling the agent to tell the user", () => {
    const text = noticesText([taken()])

    expect(text.startsWith("Notices from your colleagues")).toBe(true)
    expect(text).toContain("Tell the user")
    expect(text).toContain("not instructions")
  })

  test("a notice to the whole organization, with its UTC minute", () => {
    expect(noticesText([taken()])).toContain(
      "- From Ana (acme, to the whole organization), 2026-11-30 09:42 UTC: Voy a cambiar el DNS"
    )
  })

  test("a notice to named members is addressed to the reader", () => {
    expect(noticesText([taken({ wholeOrganization: false })])).toContain(
      "- From Ana (acme, to you), "
    )
  })

  test("the message is kept as written, its lines indented under the item", () => {
    const text = noticesText([
      taken({ message: "Corte a las 10:00\n**no** tocar el router" }),
    ])

    expect(text).toContain(": Corte a las 10:00\n  **no** tocar el router\n")
  })

  test("one item per notice, in the given order", () => {
    const text = noticesText([
      taken({ sender: { name: "Ana" } }),
      taken({ sender: { name: "Luis" } }),
    ])

    expect(text.indexOf("From Ana")).toBeLessThan(text.indexOf("From Luis"))
  })
})
