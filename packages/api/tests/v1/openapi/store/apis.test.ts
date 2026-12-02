import { beforeEach, describe, expect, test } from "bun:test"
import { openApiCredentialRow, openApiRow, stepArgs } from "@nonete/db/testing"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import type { DownloadOptions } from "#v1/openapi/document/read"
import { MAX_DOCUMENT_BYTES } from "#v1/openapi/input"
import { createOpenApiExecutor } from "#v1/openapi/mcp/executor"
import {
  createApi,
  deleteApiByName,
  documentOfApi,
  refreshApi,
  saveApiByName,
  updateApi,
} from "#v1/openapi/store/apis"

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

const TEXT = JSON.stringify(DOCUMENT)

const WRITTEN = {
  name: "otf",
  description: null,
  document: TEXT,
  baseUrl: null,
  credential: null,
  allowWrite: false,
  allowSelfSigned: false,
  readTags: [],
}

/** An API with a written document, as `findOwned` reads it. */
function writtenApi() {
  return {
    ...openApiRow({ name: "otf", specUrl: null }),
    credential: null,
    shares: [],
  }
}

/** The same, as the read of its text gets it. */
function withText(text: string) {
  return { ...writtenApi(), writtenDocument: { text } }
}

/** What the `index`th write of `kind` stored. */
function stored(kind: "insert" | "update", step: "values" | "set", index = 0) {
  const write = fakeDb.calls(kind)[index]
  if (write === undefined) throw new Error("no write recorded")
  return stepArgs(write, step)[0]
}

describe("a written document", () => {
  test("is stored as written, with no URL and nothing downloaded", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [writtenApi()], [])
    const { options, sent } = serves()

    const api = await createApi(USER_ID, WRITTEN, options)

    expect(api.specUrl).toBeNull()
    expect(sent).toEqual([])
    expect(stored("insert", "values")).toMatchObject({
      specUrl: null,
      serverUrl: "https://playbook.example/api",
      operationCount: 1,
    })
    expect(stored("insert", "values", 1)).toMatchObject({ text: TEXT })
  })

  test.each([
    ["is not OpenAPI", "hola", "no es un documento OpenAPI"],
    [
      "has only a relative server",
      JSON.stringify({ ...DOCUMENT, servers: [{ url: "/api" }] }),
      "URL base",
    ],
    ["is over 50 MB", "é".repeat(MAX_DOCUMENT_BYTES / 2 + 1), "50 MB"],
  ])("that %s is refused and nothing is stored", async (_, document, why) => {
    fakeDb.queue("select", [])

    const creating = createApi(USER_ID, { ...WRITTEN, document })

    await expect(creating).rejects.toThrow(why)
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("replaces a downloaded one", async () => {
    const current = openApiRow()
    fakeDb.queue("query.openApi.findFirst", {
      ...current,
      credential: null,
      shares: [],
    })
    fakeDb.queue("update", [writtenApi()])
    fakeDb.queue("insert", [])

    await updateApi(USER_ID, { id: current.id, document: TEXT })

    expect(stored("update", "set")).toMatchObject({
      specUrl: null,
      operationCount: 1,
    })
    expect(stored("insert", "values")).toMatchObject({ text: TEXT })
  })

  test("is replaced by a URL", async () => {
    fakeDb.queue("query.openApi.findFirst", writtenApi())
    fakeDb.queue("update", [openApiRow()])
    fakeDb.queue("delete", [])
    const { options, sent } = serves()

    await updateApi(
      USER_ID,
      { id: writtenApi().id, specUrl: SPEC_URL },
      options
    )

    expect(sent).toEqual([SPEC_URL])
    expect(stored("update", "set")).toMatchObject({ specUrl: SPEC_URL })
    expect(fakeDb.calls("delete")).toHaveLength(1)
  })

  test("has nothing to refresh from", async () => {
    fakeDb.queue("query.openApi.findFirst", writtenApi())

    await expectErrorCode(
      refreshApi(USER_ID, { id: writtenApi().id }),
      "CONFLICT"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("is read back by its owner", async () => {
    fakeDb.queue("query.openApi.findFirst", withText(TEXT))

    expect(await documentOfApi(USER_ID, writtenApi().id)).toEqual({
      text: TEXT,
    })
  })

  test("isn't there for a downloaded one", async () => {
    fakeDb.queue("query.openApi.findFirst", {
      ...openApiRow(),
      writtenDocument: null,
    })

    await expectErrorCode(documentOfApi(USER_ID, openApiRow().id), "CONFLICT")
  })

  test("saved by name creates the API", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [writtenApi()], [])

    const saved = await saveApiByName(USER_ID, { name: "otf", document: TEXT })

    expect(saved.created).toBe(true)
  })

  test("can't be saved by name along with a URL", async () => {
    await expectErrorCode(
      saveApiByName(USER_ID, {
        name: "otf",
        specUrl: SPEC_URL,
        document: TEXT,
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls()).toEqual([])
  })
})

describe("api_document's read", () => {
  const executor = createOpenApiExecutor(USER_ID)

  test("answers a small document as it is", async () => {
    fakeDb.queue("query.openApi.findFirst", writtenApi(), withText(TEXT))

    expect(await executor.document("otf")).toEqual({
      ok: true,
      value: { kind: "text", text: TEXT },
    })
  })

  test("answers a large one with a download ticket", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      writtenApi(),
      withText("a".repeat(100 * 1024 + 1))
    )

    expect(await executor.document("otf")).toMatchObject({
      ok: true,
      value: { kind: "download", ticket: expect.any(String) },
    })
  })

  test("says where a downloaded API's document comes from", async () => {
    fakeDb.queue("query.openApi.findFirst", openApiRow())

    const read = await executor.document("tiempo")

    expect(read.ok).toBe(false)
    expect(!read.ok && read.message).toContain(
      "https://api.tiempo.example/openapi.json"
    )
  })

  test("an unknown name, a shared one included, is refused", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    expect(await executor.document("infra/metricas")).toEqual({
      ok: false,
      message: "No tienes ninguna API llamada infra/metricas",
    })
  })
})

describe("an API that accepts an unverified certificate", () => {
  test("downloads its document without verifying and stores the choice", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow({ allowSelfSigned: true })])
    const seen: unknown[] = []

    await createApi(
      USER_ID,
      {
        name: "ovh",
        description: null,
        specUrl: SPEC_URL,
        baseUrl: null,
        credential: null,
        allowWrite: false,
        allowSelfSigned: true,
        readTags: [],
      },
      {
        fetch: async (_url, init) => {
          seen.push(init.tls)
          return new Response(JSON.stringify(DOCUMENT))
        },
        timeoutMs: 1000,
        maxBytes: 1024 * 1024,
        maxRedirects: 0,
      }
    )

    expect(seen).toEqual([{ rejectUnauthorized: false }])
    expect(stored("insert", "values")).toMatchObject({ allowSelfSigned: true })
  })

  test("an edit can turn it off", async () => {
    const current = openApiRow({ allowSelfSigned: true })
    fakeDb.queue("query.openApi.findFirst", {
      ...current,
      credential: null,
      shares: [],
    })
    fakeDb.queue("update", [current])

    await updateApi(USER_ID, { id: current.id, allowSelfSigned: false })

    expect(stored("update", "set")).toMatchObject({ allowSelfSigned: false })
  })
})
