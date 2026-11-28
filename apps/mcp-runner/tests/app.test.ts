import { afterEach, describe, expect, test } from "bun:test"
import { createApp } from "@/app"
import { closePools, createPool, fakeConfig } from "./helpers"

afterEach(closePools)

const TOKEN = "unit-test-token-at-least-32-characters"
const ID = "00000000-0000-4000-8000-000000000002"

async function app() {
  const { pool } = await createPool()
  return createApp({ pool, token: TOKEN })
}

function post(path: string, body: unknown, token = TOKEN) {
  return new Request(`http://runner${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  })
}

describe("runner API", () => {
  test("/health answers without a token", async () => {
    const response = await (await app()).fetch(
      new Request("http://runner/health")
    )
    expect(response.status).toBe(200)
    expect(await response.text()).toBe("ok")
  })

  test("a wrong token is 401 and starts nothing", async () => {
    const runner = await app()
    const response = await runner.fetch(
      post(`/servers/${ID}/tools`, { config: fakeConfig() }, "wrong")
    )
    expect(response.status).toBe(401)
    const states = await runner.fetch(post("/states", { ids: [ID] }))
    expect(await states.json()).toMatchObject({
      states: [{ id: ID, status: "stopped" }],
    })
  })

  test("a missing token is 401", async () => {
    const response = await (await app()).fetch(
      new Request("http://runner/states", { method: "POST", body: "{}" })
    )
    expect(response.status).toBe(401)
  })

  test("lists tools and calls one", async () => {
    const runner = await app()
    const tools = await runner.fetch(
      post(`/servers/${ID}/tools`, { config: fakeConfig() })
    )
    expect(tools.status).toBe(200)
    const listed: unknown = await tools.json()
    expect(listed).toMatchObject({
      tools: expect.arrayContaining([expect.objectContaining({ name: "pid" })]),
    })
    const call = await runner.fetch(
      post(`/servers/${ID}/call`, { config: fakeConfig(), tool: "fail" })
    )
    expect(await call.json()).toMatchObject({
      result: { isError: true, content: [{ type: "text", text: "it failed" }] },
    })
  })

  test("an unknown tool is 404 with its code", async () => {
    const response = await (await app()).fetch(
      post(`/servers/${ID}/call`, { config: fakeConfig(), tool: "nope" })
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({
      error: { code: "UNKNOWN_TOOL" },
    })
  })

  test("an invalid body is 400", async () => {
    const response = await (await app()).fetch(
      post(`/servers/${ID}/tools`, { config: { name: "x" } })
    )
    expect(response.status).toBe(400)
  })

  test("stop answers stopped", async () => {
    const runner = await app()
    await runner.fetch(post(`/servers/${ID}/tools`, { config: fakeConfig() }))
    const response = await runner.fetch(post(`/servers/${ID}/stop`, {}))
    expect(await response.json()).toEqual({ stopped: true })
  })
})

describe("runner API without a token", () => {
  test("answers /health and refuses everything else", async () => {
    const { pool } = await createPool()
    const runner = createApp({ pool, token: undefined })

    const health = await runner.fetch(new Request("http://runner/health"))
    expect(health.status).toBe(200)

    for (const bearer of ["", "undefined"]) {
      const response = await runner.fetch(
        post("/states", { ids: [ID] }, bearer)
      )
      expect(response.status).toBe(401)
    }
  })
})
