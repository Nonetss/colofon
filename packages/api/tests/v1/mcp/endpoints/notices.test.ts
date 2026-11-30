import { describe, expect, test } from "bun:test"
import { serveNotices } from "#v1/mcp/endpoints/notices"
import type { TakenNotice } from "#v1/notice/output"

const pending: TakenNotice = {
  id: "notice-1",
  kind: "notice",
  refersTo: null,
  organization: { slug: "acme", name: "Acme" },
  resource: null,
  level: "info",
  startsAt: null,
  endsAt: null,
  wholeOrganization: true,
  message: "Voy a cambiar el DNS",
  createdAt: "2026-11-30T09:42:00.000Z",
  expiresAt: "2026-12-01T09:42:00.000Z",
  sender: { name: "Ana" },
}

describe("serveNotices", () => {
  test("nothing pending is 204 with an empty body", async () => {
    const response = await serveNotices(async () => ({ notices: [] }))

    expect(response.status).toBe(204)
    expect(await response.text()).toBe("")
    expect(response.headers.get("cache-control")).toBe("no-store")
  })

  test("pending notices are 200 plain text for the agent", async () => {
    const response = await serveNotices(async () => ({ notices: [pending] }))

    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8"
    )
    const body = await response.text()
    expect(body).toContain("Notices from your colleagues")
    expect(body).toContain("Voy a cambiar el DNS")
  })

  test("takes the notices once per request", async () => {
    let takes = 0
    await serveNotices(async () => {
      takes += 1
      return { notices: [] }
    })

    expect(takes).toBe(1)
  })
})
