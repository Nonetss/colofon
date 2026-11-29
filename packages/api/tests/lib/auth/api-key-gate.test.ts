import { describe, expect, mock, test } from "bun:test"
import { handleAuthRequest } from "#lib/auth/api-key-gate"

const KEY = { "x-api-key": "colofon_test-key" }

async function handle(
  method: string,
  path: string,
  headers: Record<string, string>
) {
  const handler = mock(async (_: Request) => new Response("handled"))
  const response = await handleAuthRequest(
    new Request(`http://backend${path}`, { method, headers }),
    handler
  )
  return { response, reached: handler.mock.calls.length === 1 }
}

describe("handleAuthRequest", () => {
  test("passes a request without a key", async () => {
    const { response, reached } = await handle(
      "POST",
      "/api/auth/organization/invite-member",
      { cookie: "session=a" }
    )
    expect(reached).toBe(true)
    expect(await response.text()).toBe("handled")
  })

  test("lets a key ask who it is", async () => {
    const { reached } = await handle(
      "GET",
      "/api/auth/get-session?disableCookieCache=true",
      KEY
    )
    expect(reached).toBe(true)
  })

  test.each([
    ["POST", "/api/auth/api-key/create"],
    ["GET", "/api/auth/api-key/list"],
    ["GET", "/api/auth/list-sessions"],
    ["POST", "/api/auth/organization/invite-member"],
    ["POST", "/api/auth/update-user"],
    ["POST", "/api/auth/get-session"],
    ["GET", "/api/auth/get-session/"],
  ])("refuses %s %s with a key, before Better Auth", async (method, path) => {
    const { response, reached } = await handle(method, path, {
      ...KEY,
      cookie: "session=a",
    })
    expect(reached).toBe(false)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      code: "FORBIDDEN",
      message: "Esta operación solo está disponible desde la web",
    })
  })
})
