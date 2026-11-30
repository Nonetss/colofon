import { beforeEach, describe, expect, test } from "bun:test"
import {
  memberRow,
  type OpenApiRow,
  openApiRow,
  organizationRow,
} from "@nonete/db/testing"
import { userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { LiveChange, LiveTarget } from "#v1/live/notifier/notifier"
import type { DownloadOptions } from "#v1/openapi/document/read"
import { openApiHandler } from "#v1/openapi/handler"
import { deleteApiByName, saveApiByName } from "#v1/openapi/store/apis"

// What the API writes push to the open pages of everyone who sees them,
// from the procedures and the MCP's `api_save` and `api_delete` alike.

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const USER_ID = "user-id"
const API_ID = "00000000-0000-4000-8000-0000000000b1"
const SPEC_URL = "https://grafana.acme.lan/public/openapi.json"
const target: LiveTarget = { kind: "api", id: API_ID, ownerId: USER_ID }

const DOCUMENT = {
  openapi: "3.1.0",
  info: { title: "Grafana", version: "11" },
  servers: [{ url: "https://grafana.acme.lan/api" }],
  paths: { "/search": { get: { operationId: "search" } } },
}

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

const options: DownloadOptions = {
  fetch: async () => new Response(JSON.stringify(DOCUMENT)),
  timeoutMs: 1000,
  maxBytes: 1024 * 1024,
  maxRedirects: 0,
}

/** The API as `findOwned` reads it, shared with `equipo`. */
function owned(overrides: Partial<OpenApiRow> = {}) {
  return {
    ...openApiRow(overrides),
    credential: null,
    shares: [{ organization: equipo }],
  }
}

const published: LiveChange = { targets: [target], topics: ["apis"] }

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  resetLive()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("API writes: live changes", () => {
  test("a create publishes apis to whoever sees the new API", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()])

    await openApiHandler.create({
      context,
      input: {
        name: "grafana",
        description: null,
        specUrl: SPEC_URL,
        baseUrl: null,
        credential: null,
        allowWrite: false,
        allowSelfSigned: false,
        readTags: [],
      },
      options,
    })

    expect(liveCalls.published).toEqual([published])
  })

  test("a create with a taken name publishes nothing", async () => {
    fakeDb.queue("select", [{ id: API_ID }])

    await expectErrorCode(
      openApiHandler.create({
        context,
        input: {
          name: "grafana",
          description: null,
          specUrl: SPEC_URL,
          baseUrl: null,
          credential: null,
          allowWrite: false,
          allowSelfSigned: false,
          readTags: [],
        },
        options,
      }),
      "CONFLICT"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("an update publishes apis to whoever sees it", async () => {
    fakeDb.queue("query.openApi.findFirst", owned())
    fakeDb.queue("update", [openApiRow()])

    await openApiHandler.update({
      context,
      input: { id: API_ID, description: "Paneles" },
    })

    expect(liveCalls.published).toEqual([published])
  })

  test("an update of another user's API publishes nothing", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    await expectErrorCode(
      openApiHandler.update({ context, input: { id: API_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("a refresh publishes apis to whoever sees it", async () => {
    fakeDb.queue("query.openApi.findFirst", owned({ specUrl: SPEC_URL }))
    fakeDb.queue("update", [openApiRow()])

    await openApiHandler.refresh({ context, input: { id: API_ID }, options })

    expect(liveCalls.published).toEqual([published])
  })

  test("a delete publishes apis to the owner and whoever saw it before", async () => {
    setLiveAudience(["luis", "marta"])
    fakeDb.queue("delete", [{ id: API_ID }])

    await openApiHandler.delete({ context, input: { id: API_ID } })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "luis", "marta"], topics: ["apis"] },
    ])
  })

  test("a delete of another user's API publishes nothing", async () => {
    fakeDb.queue("delete", [])

    await expectErrorCode(
      openApiHandler.delete({ context, input: { id: API_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("a share publishes apis to whoever saw it before and sees it after", async () => {
    setLiveAudience(["luis"])
    fakeDb.queue("query.openApi.findFirst", owned())
    fakeDb.queue("delete", [])

    await openApiHandler.share({
      context,
      input: { id: API_ID, organizationIds: [] },
    })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: ["luis"], targets: [target], topics: ["apis"] },
    ])
  })

  test("a refused share reads no audience and publishes nothing", async () => {
    fakeDb.queue("query.openApi.findFirst", owned())
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: equipo.id }), organization: equipo },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      openApiHandler.share({
        context,
        input: { id: API_ID, organizationIds: [equipo.id] },
      }),
      "CONFLICT"
    )
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("saving by name from the MCP publishes apis", async () => {
    fakeDb.queue("query.openApi.findFirst", openApiRow(), owned())
    fakeDb.queue("update", [openApiRow()])

    await saveApiByName(
      USER_ID,
      { name: "grafana", description: "Paneles" },
      options
    )

    expect(liveCalls.published).toEqual([published])
  })

  test("deleting by name from the MCP publishes apis", async () => {
    fakeDb.queue("query.openApi.findFirst", openApiRow())
    fakeDb.queue("delete", [{ id: API_ID }])

    await deleteApiByName(USER_ID, "grafana")

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], topics: ["apis"] },
    ])
  })

  test("deleting an unknown name from the MCP publishes nothing", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    await expectErrorCode(deleteApiByName(USER_ID, "nada"), "NOT_FOUND")
    expect(liveCalls.published).toEqual([])
  })
})
