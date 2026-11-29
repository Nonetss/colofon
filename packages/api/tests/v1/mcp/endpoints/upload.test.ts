import { beforeEach, describe, expect, test } from "bun:test"
import {
  type OpenApiRow,
  openApiCredentialRow,
  openApiRow,
} from "@nonete/db/testing"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  acceptsMediaType,
  DEFAULT_UPLOAD_OPTIONS,
  serveUpload,
  type UploadOptions,
} from "#v1/mcp/endpoints/upload"
import { columnsOf, encryptApiCredential } from "#v1/openapi/credential/secret"
import { clearTickets, issueTicket } from "#v1/openapi/mcp/tickets"

const USER_ID = "user-id"
const TOKEN = "token-de-archivo"
const API_ID = openApiRow().id

const DOCUMENT = {
  openapi: "3.1.0",
  info: { title: "Archivo", version: "1" },
  paths: {
    "/orgs/{org}/documents": {
      post: {
        operationId: "uploadDocument",
        requestBody: { content: { "multipart/form-data": {} } },
      },
    },
  },
}

const MULTIPART = "multipart/form-data; boundary=XYZ"

/** Bytes that are not UTF-8, to prove they arrive untouched. */
const BYTES = new Uint8Array([0x2d, 0x2d, 0x58, 0x00, 0xff, 0xfe, 0x0a])

function apiRow(overrides: Partial<OpenApiRow> = {}): OpenApiRow {
  return openApiRow({
    name: "archivo",
    document: DOCUMENT,
    baseUrl: "https://archivo.example/api",
    allowWrite: true,
    ...overrides,
  })
}

function credentialRow() {
  const secret = { kind: "bearer", token: TOKEN } as const
  const row = openApiCredentialRow({ apiId: API_ID, userId: USER_ID })
  return {
    ...row,
    ...columnsOf(secret),
    ciphertext: encryptApiCredential(secret, { id: row.id, userId: USER_ID }),
  }
}

function queue(api: OpenApiRow = apiRow()) {
  fakeDb.queue("query.openApi.findFirst", api)
  fakeDb.queue("select", [credentialRow()])
  fakeDb.queue("update", [])
}

function ticket(apiId = API_ID): string {
  return issueTicket({
    kind: "call",
    userId: USER_ID,
    apiId,
    input: {
      address: "archivo",
      operation: "uploadDocument",
      path: { org: "o1" },
      headers: { "x-extra": "1" },
    },
  })
}

type Sent = { url: string; method: string; headers: Headers; bytes: number[] }

function sender(
  response: () => Response = () => new Response('{"id":"d1"}'),
  maxBytes = 1024
) {
  const sent: Sent[] = []
  const options: UploadOptions = {
    maxBytes,
    send: {
      ...DEFAULT_UPLOAD_OPTIONS.send,
      // Reads the body while its temporary file still exists.
      fetch: async (url, init) => {
        const body = await new Response(init.body).arrayBuffer()
        sent.push({
          url,
          method: init.method ?? "",
          headers: new Headers(init.headers),
          bytes: [...new Uint8Array(body)],
        })
        return response()
      },
    },
  }
  return { options, sent }
}

function upload(
  value: string | null,
  { body = BYTES, contentType = MULTIPART, method = "POST" } = {}
): Request {
  const headers = new Headers({
    "content-type": contentType,
    cookie: "session=mine",
  })
  if (value !== null) headers.set("x-upload-ticket", value)
  return new Request("https://docs.example.org/mcp/upload", {
    method,
    headers,
    body,
  })
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64")
  clearTickets()
})

describe("serveUpload", () => {
  test("forwards the bytes and their type with the credential, and no header of the upload", async () => {
    queue()
    const { options, sent } = sender()

    const response = await serveUpload(upload(ticket()), options)

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(sent).toHaveLength(1)
    expect(sent[0]?.method).toBe("POST")
    expect(sent[0]?.url).toBe("https://archivo.example/api/orgs/o1/documents")
    expect(sent[0]?.bytes).toEqual([...BYTES])
    expect(Object.fromEntries(sent[0]?.headers ?? [])).toEqual({
      authorization: `Bearer ${TOKEN}`,
      "content-type": MULTIPART,
      "x-extra": "1",
    })
    expect(fakeDb.calls("update")).toHaveLength(1)
  })

  test("answers 200 with the API's own status, the credential masked", async () => {
    queue()
    const { options } = sender(
      () => new Response(`bad token ${TOKEN}`, { status: 422 })
    )

    const response = await serveUpload(upload(ticket()), options)
    const text = await response.text()

    expect(response.status).toBe(200)
    expect(text).toContain("HTTP 422")
    expect(text).toContain("[credential:archivo]")
    expect(text).not.toContain(TOKEN)
  })

  test("a failure to reach the API is 502, masked", async () => {
    queue()
    const { options } = sender(() => {
      throw new Error(`refused ${TOKEN}`)
    })

    const response = await serveUpload(upload(ticket()), options)

    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain(TOKEN)
  })

  test("a ticket works once, even when its upload was refused", async () => {
    queue()
    const value = ticket()
    const { options, sent } = sender()

    const first = await serveUpload(
      upload(value, { body: new Uint8Array(2000) }),
      options
    )
    const second = await serveUpload(upload(value), options)

    expect(first.status).toBe(413)
    expect(second.status).toBe(401)
    expect(sent).toEqual([])
  })

  async function refused(request: Request, status: number, maxBytes?: number) {
    const { options, sent } = sender(undefined, maxBytes)
    const response = await serveUpload(request, options)
    expect(response.status).toBe(status)
    expect(sent).toEqual([])
    expect(fakeDb.calls("update")).toEqual([])
    return await response.text()
  }

  test("without a valid ticket", async () => {
    await refused(upload(null), 401)
    await refused(upload("guess"), 401)
  })

  test("another method", async () => {
    await refused(upload(ticket(), { method: "PATCH" }), 405)
  })

  test("an empty body", async () => {
    queue()
    await refused(upload(ticket(), { body: new Uint8Array() }), 400)
  })

  test("a body over the limit that doesn't say its length", async () => {
    queue()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(6))
        controller.enqueue(new Uint8Array(6))
        controller.close()
      },
    })
    const request = new Request("https://docs.example.org/mcp/upload", {
      method: "POST",
      headers: { "content-type": MULTIPART, "x-upload-ticket": ticket() },
      body: stream,
    })

    await refused(request, 413, 10)
  })

  test("a declared length over the limit, before looking anything up", async () => {
    const request = upload(ticket())
    request.headers.set("content-length", "5000")

    await refused(request, 413)

    expect(fakeDb.calls("query.openApi.findFirst")).toEqual([])
  })

  test("a content type the operation doesn't take", async () => {
    queue()
    const message = await refused(
      upload(ticket(), { contentType: "application/pdf" }),
      415
    )
    expect(message).toContain("takes multipart/form-data")
  })

  test("writing turned off since the ticket was issued", async () => {
    queue(apiRow({ allowWrite: false }))
    await refused(upload(ticket()), 403)
  })

  test("an API deleted since the ticket was issued", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    await refused(upload(ticket()), 403)
  })

  test("another API saved under the same name", async () => {
    queue()
    await refused(upload(ticket("another-id")), 403)
  })
})

describe("acceptsMediaType", () => {
  test.each([
    [[], "image/png", true],
    [["multipart/form-data"], "Multipart/Form-Data; boundary=a", true],
    [["image/*"], "image/png", true],
    [["*/*"], "text/plain", true],
    [["image/*"], "application/pdf", false],
    [["application/zip"], "application/pdf", false],
  ])("%p takes %s: %p", (declared, given, expected) => {
    expect(acceptsMediaType(declared, given)).toBe(expected)
  })
})

describe("a document's tickets", () => {
  const TEXT = JSON.stringify({
    openapi: "3.1.0",
    info: { title: "NAS", version: "1" },
    servers: [{ url: "https://nas.example/api" }],
    paths: { "/pools": { get: {} } },
  })

  function saveTicket(): string {
    return issueTicket({
      kind: "save",
      userId: USER_ID,
      input: { name: "nas" },
    })
  }

  function downloadTicket(): string {
    return issueTicket({ kind: "download", userId: USER_ID, apiId: API_ID })
  }

  function send(value: string, body: string, method = "PUT"): Request {
    return new Request("https://docs.example.org/mcp/upload", {
      method,
      headers: { "x-upload-ticket": value },
      body,
    })
  }

  function get(value: string): Request {
    return new Request("https://docs.example.org/mcp/upload", {
      headers: { "x-upload-ticket": value },
    })
  }

  test("a received document saves the API", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [apiRow({ name: "nas", specUrl: null })], [])

    const response = await serveUpload(send(saveTicket(), TEXT))

    expect(response.status).toBe(200)
    expect(await response.text()).toContain("Created the API nas")
    expect(fakeDb.calls("insert")).toHaveLength(2)
  })

  test("a refused save is 422 and stores nothing", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    fakeDb.queue("select", [])

    const response = await serveUpload(send(saveTicket(), "hola"))

    expect(response.status).toBe(422)
    expect(await response.text()).toContain("no es un documento OpenAPI")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("an empty document is 400 and one over 10 MB is 413", async () => {
    const empty = await serveUpload(send(saveTicket(), ""))
    const huge = await serveUpload(
      send(saveTicket(), "a".repeat(10 * 1024 * 1024 + 1))
    )

    expect(empty.status).toBe(400)
    expect(huge.status).toBe(413)
    expect(fakeDb.calls()).toEqual([])
  })

  test("a download answers the written text", async () => {
    fakeDb.queue("query.openApi.findFirst", {
      ...apiRow({ specUrl: null }),
      writtenDocument: { text: TEXT },
    })

    const response = await serveUpload(get(downloadTicket()))

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.text()).toBe(TEXT)
  })

  test("a download of an API since deleted is 403", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    const response = await serveUpload(get(downloadTicket()))

    expect(response.status).toBe(403)
  })

  test("each ticket serves only what it was asked for", async () => {
    const call = await serveUpload(get(ticket()))
    const save = await serveUpload(get(saveTicket()))
    const download = await serveUpload(send(downloadTicket(), TEXT))

    expect([call.status, save.status, download.status]).toEqual([405, 405, 405])
    expect(fakeDb.calls()).toEqual([])
  })
})
