import { beforeEach, describe, expect, test } from "bun:test"
import { openApiCredentialRow, openApiRow } from "@nonete/db/testing"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import type { DownloadOptions } from "#v1/openapi/document"
import { createOpenApiExecutor } from "#v1/openapi/executor"
import { deleteApiByName, saveApiByName } from "#v1/openapi/store"

const KEY = Buffer.alloc(32, 7).toString("base64")
const USER_ID = "user-id"
const SPEC_URL = "https://playbook.example/api/openapi.json"

const DOCUMENT = {
  openapi: "3.1.0",
  info: { title: "Playbook", version: "v1" },
  servers: [{ url: "https://playbook.example/api" }],
  paths: { "/health": { get: { operationId: "health" } } },
}

/** Download options that serve the document and count the downloads. */
function serves() {
  const sent: string[] = []
  const options: DownloadOptions = {
    fetch: async (url) => {
      sent.push(url)
      return new Response(JSON.stringify(DOCUMENT))
    },
    timeoutMs: 1000,
    maxBytes: 1024 * 1024,
    maxRedirects: 0,
  }
  return { options, sent }
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("saveApiByName", () => {
  test("an unknown name without a document URL is BAD_REQUEST and nothing is downloaded", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    const { options, sent } = serves()

    const saving = saveApiByName(USER_ID, { name: "playbook" }, options)

    await expect(saving).rejects.toThrow("specUrl")
    expect(sent).toEqual([])
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a new API needs every part of its key", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    const { options, sent } = serves()

    await expectErrorCode(
      saveApiByName(
        USER_ID,
        {
          name: "playbook",
          specUrl: SPEC_URL,
          credential: { kind: "header", headerName: "X-Api-Key" },
        },
        options
      ),
      "BAD_REQUEST"
    )
    expect(sent).toEqual([])
  })

  test("an unknown name with a document URL creates the API with its key", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    fakeDb.queue("select", [])
    fakeDb.queue(
      "insert",
      [openApiRow({ name: "playbook" })],
      [openApiCredentialRow()]
    )
    const { options, sent } = serves()

    const saved = await saveApiByName(
      USER_ID,
      {
        name: "playbook",
        specUrl: SPEC_URL,
        credential: { kind: "bearer", token: "token-largo" },
      },
      options
    )

    expect(saved.created).toBe(true)
    expect(sent).toEqual([SPEC_URL])
    expect(fakeDb.calls("insert")).toHaveLength(2)
  })

  test("an existing name is updated, keeping what the input leaves out", async () => {
    const existing = openApiRow({ name: "playbook" })
    fakeDb.queue("query.openApi.findFirst", existing, {
      ...existing,
      credential: null,
      shares: [],
    })
    fakeDb.queue("update", [existing])
    const { options, sent } = serves()

    const saved = await saveApiByName(
      USER_ID,
      { name: "playbook", description: "Ejecuta playbooks" },
      options
    )

    expect(saved.created).toBe(false)
    expect(sent).toEqual([])
    expect(fakeDb.calls("update")).toHaveLength(1)
  })
})

describe("deleteApiByName", () => {
  test("an unknown name is NOT_FOUND and nothing is deleted", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    await expectErrorCode(deleteApiByName(USER_ID, "nada"), "NOT_FOUND")
    expect(fakeDb.calls("delete")).toEqual([])
  })

  test("deletes the caller's API by name", async () => {
    const existing = openApiRow({ name: "playbook" })
    fakeDb.queue("query.openApi.findFirst", existing)
    fakeDb.queue("delete", [{ id: existing.id }])

    expect(await deleteApiByName(USER_ID, "playbook")).toEqual({
      id: existing.id,
      success: true,
    })
  })
})

describe("the executor's writes", () => {
  test("without the encryption key, saving and deleting are refused as messages", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined
    const executor = createOpenApiExecutor(USER_ID)

    expect(await executor.save({ name: "playbook" })).toEqual({
      ok: false,
      message: "Las APIs no están configuradas en este servidor",
    })
    expect(await executor.remove("playbook")).toMatchObject({ ok: false })
    expect(fakeDb.calls()).toEqual([])
  })
})
