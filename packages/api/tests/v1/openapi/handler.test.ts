import { beforeEach, describe, expect, test } from "bun:test"
import {
  type FakeDbCall,
  memberRow,
  type OpenApiCredentialRow,
  type OpenApiRow,
  openApiCredentialRow,
  openApiRow,
  organizationRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import { z } from "zod"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { clearTokenCache } from "#v1/openapi/credential/oauth2"
import {
  type ApiCredentialSecret,
  columnsOf,
  decryptApiCredential,
  encryptApiCredential,
} from "#v1/openapi/credential/secret"
import type { DownloadOptions } from "#v1/openapi/document/read"
import { openApiHandler } from "#v1/openapi/handler"
import { openApiRouter } from "#v1/openapi/router"

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const USER_ID = "user-id"
const API_ID = "00000000-0000-4000-8000-0000000000b1"
const CREDENTIAL_ID = "00000000-0000-4000-8000-0000000000a1"
const SPEC_URL = "https://grafana.acme.lan/public/openapi.json"
const TOKEN = "token-largo"

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

const DOCUMENT = {
  openapi: "3.1.0",
  info: { title: "Grafana", version: "11" },
  servers: [{ url: "https://grafana.acme.lan/api" }],
  paths: {
    "/search": { get: { operationId: "search" } },
    "/dashboards/uid/{uid}": { get: { operationId: "getDashboardByUid" } },
  },
}

/** The API's credential row holding `secret`. */
function credentialRow(
  secret: ApiCredentialSecret = { kind: "bearer", token: TOKEN }
): OpenApiCredentialRow {
  return openApiCredentialRow({
    ...columnsOf(secret),
    ciphertext: encryptApiCredential(secret, {
      id: CREDENTIAL_ID,
      userId: USER_ID,
    }),
  })
}

type Sent = { url: string; headers: Headers }

/** Download options whose fetch answers `response` and records requests. */
function download(response: () => Response) {
  const sent: Sent[] = []
  const options: DownloadOptions = {
    fetch: async (url, init) => {
      sent.push({ url, headers: new Headers(init.headers) })
      return response()
    },
    timeoutMs: 1000,
    maxBytes: 1024 * 1024,
    maxRedirects: 0,
  }
  return { options, sent }
}

function serves(document: unknown) {
  return download(() => new Response(JSON.stringify(document)))
}

/** An API row as `findOwned` reads it: with its credential and shares. */
function owned(
  row: OpenApiRow,
  credential: OpenApiCredentialRow | null = null,
  organizations: (typeof equipo)[] = []
) {
  return {
    ...row,
    credential,
    shares: organizations.map((organization) => ({ organization })),
  }
}

const writtenCredential = z.object({
  id: z.string().optional(),
  apiId: z.string().optional(),
  kind: z.string().optional(),
  ciphertext: z.string().optional(),
  headerName: z.string().nullable().optional(),
  paramName: z.string().nullable().optional(),
  username: z.string().nullable().optional(),
  tokenUrl: z.string().nullable().optional(),
  scope: z.string().nullable().optional(),
  clientAuth: z.enum(["body", "basic"]).nullable().optional(),
  parts: z
    .array(
      z.object({ location: z.enum(["header", "query"]), name: z.string() })
    )
    .nullable()
    .optional(),
})

function written(call: FakeDbCall | undefined, step: "values" | "set") {
  if (!call) throw new Error("no write recorded")
  return writtenCredential.parse(stepArgs(call, step)[0])
}

/** What written credential columns hold, read back for `id`. */
function decrypted(columns: z.infer<typeof writtenCredential>, id: string) {
  return decryptApiCredential({
    id,
    userId: USER_ID,
    kind: columns.kind ?? "",
    ciphertext: columns.ciphertext ?? "",
    headerName: columns.headerName ?? null,
    paramName: columns.paramName ?? null,
    username: columns.username ?? null,
    parts: columns.parts ?? null,
    tokenUrl: columns.tokenUrl ?? null,
    scope: columns.scope ?? null,
    clientAuth: columns.clientAuth ?? null,
  })
}

const create = {
  name: "grafana",
  description: null,
  specUrl: SPEC_URL,
  baseUrl: null,
  credential: null,
  allowWrite: false,
  allowSelfSigned: false,
  readTags: [],
}

/** A document whose reads are POST, tagged `read`, like Komodo's. */
const RPC_DOCUMENT = {
  openapi: "3.1.0",
  info: { title: "komodo_client", version: "2.3.3" },
  servers: [{ url: "https://komodo.acme.lan" }],
  paths: {
    "/read/ListServers": {
      post: { operationId: "list_servers", tags: ["read"] },
    },
    "/execute/Deploy": { post: { operationId: "deploy", tags: ["execute"] } },
  },
}

const KOMODO_KEY = {
  kind: "custom" as const,
  parts: [
    { location: "header" as const, name: "X-Api-Key", value: "clave-larga" },
    {
      location: "header" as const,
      name: "X-Api-Secret",
      value: "secreto-largo",
    },
  ],
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
  clearTokenCache()
})

describe("openApi.list", () => {
  test("without the encryption key, says so and reads nothing", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    expect(await openApiHandler.list({ context })).toEqual({
      enabled: false,
      apis: [],
      shared: [],
    })
    expect(fakeDb.calls()).toEqual([])
  })

  test("lists the own APIs with where their credential goes, then the shared ones with their address and without spec URL or credential", async () => {
    const shared = openApiRow({
      id: "00000000-0000-4000-8000-0000000000b3",
      userId: "ana-id",
      name: "metricas",
      specUrl: "https://secreto.example/openapi.json",
    })
    fakeDb.queue("query.openApi.findMany", [
      owned(
        openApiRow({ name: "grafana" }),
        credentialRow({
          kind: "header",
          headerName: "X-Api-Key",
          value: "valor-largo",
        }),
        [equipo]
      ),
      owned(
        openApiRow({
          id: "00000000-0000-4000-8000-0000000000b2",
          name: "tiempo",
        })
      ),
    ])
    fakeDb.queue(
      "select",
      [
        {
          api: shared,
          organization: { id: equipo.id, name: equipo.name, slug: "infra" },
          ownerName: "Ana",
        },
      ],
      [openApiCredentialRow({ apiId: shared.id, ciphertext: "roto" })]
    )

    const listed = await openApiHandler.list({ context })

    expect(listed.apis[0]).toMatchObject({
      name: "grafana",
      status: "usable",
      hasCredential: true,
      credential: { kind: "header", headerName: "X-Api-Key" },
      organizations: [{ slug: "equipo-docs" }],
    })
    expect(listed.apis[1]).toMatchObject({
      name: "tiempo",
      hasCredential: false,
      credential: null,
    })
    expect(listed.shared[0]).toMatchObject({
      name: "metricas",
      address: "infra/metricas",
      ownerName: "Ana",
      status: "credential-unreadable",
    })
    const text = JSON.stringify(listed)
    expect(text).not.toContain("secreto.example")
    expect(text).not.toContain("valor-largo")
  })

  test("accepts an API key", async () => {
    fakeDb.queue("query.openApi.findMany", [])
    fakeDb.queue("select", [])

    expect(
      await call(openApiRouter.list, undefined, { context: apiKeyContext() })
    ).toEqual({ enabled: true, apis: [], shared: [] })
  })
})

describe("openApi.create", () => {
  test("only from a browser session", async () => {
    await expectErrorCode(
      call(openApiRouter.create, create, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("is SERVICE_UNAVAILABLE without the encryption key", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    await expectErrorCode(
      openApiHandler.create({ context, input: create }),
      "SERVICE_UNAVAILABLE"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("refuses a bad URL, a base URL with a query and a credential that steers the request", async () => {
    const refused = [
      { ...create, specUrl: "ftp://x/openapi.json" },
      { ...create, baseUrl: "https://x.example/api?x=1" },
      {
        ...create,
        credential: { kind: "header" as const, headerName: "Host", value: "x" },
      },
      {
        ...create,
        credential: { kind: "query" as const, paramName: "a&b", value: "x" },
      },
      {
        ...create,
        credential: {
          kind: "basic" as const,
          username: "ana:x",
          password: "x",
        },
      },
    ]
    for (const input of refused) {
      await expectErrorCode(
        call(openApiRouter.create, input, { context }),
        "BAD_REQUEST"
      )
    }
    expect(fakeDb.calls()).toEqual([])
  })

  test("a taken name is CONFLICT and nothing is downloaded", async () => {
    fakeDb.queue("select", [{ id: "other" }])
    const { options, sent } = serves(DOCUMENT)

    await expectErrorCode(
      openApiHandler.create({ context, input: create, options }),
      "CONFLICT"
    )
    expect(sent).toEqual([])
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a failed download is BAD_REQUEST saying why, and nothing is stored", async () => {
    fakeDb.queue("select", [])
    const { options } = download(() => new Response("no", { status: 503 }))

    const creating = openApiHandler.create({ context, input: create, options })

    await expect(creating).rejects.toThrow("respondió 503")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a page that isn't OpenAPI is BAD_REQUEST and nothing is stored", async () => {
    fakeDb.queue("select", [])
    const { options } = download(() => new Response("<html></html>"))

    await expectErrorCode(
      openApiHandler.create({ context, input: create, options }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a document without servers needs a base URL", async () => {
    fakeDb.queue("select", [])
    const { options } = serves({ ...DOCUMENT, servers: undefined })

    const creating = openApiHandler.create({ context, input: create, options })

    await expect(creating).rejects.toThrow("escribe la URL base")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("stores the document with its title, server and operation count, and no credential", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()])
    const { options } = serves(DOCUMENT)

    const created = await openApiHandler.create({
      context,
      input: create,
      options,
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toMatchObject({
      title: "Grafana",
      serverUrl: "https://grafana.acme.lan/api",
      operationCount: 2,
    })
    expect(fakeDb.calls("insert")).toHaveLength(1)
    expect(created.credential).toBeNull()
  })

  test("stores its own credential encrypted, with the plain parts in the clear, in the same transaction", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()], [credentialRow()])
    const { options } = serves(DOCUMENT)
    const secret = {
      kind: "header" as const,
      headerName: "X-Api-Key",
      value: "valor-nuevo",
    }

    const created = await openApiHandler.create({
      context,
      input: { ...create, credential: secret },
      options,
    })

    expect(fakeDb.calls("transaction")).toHaveLength(1)
    const columns = written(fakeDb.calls("insert")[1], "values")
    expect(columns).toMatchObject({ apiId: API_ID, headerName: "X-Api-Key" })
    expect(columns.ciphertext).not.toContain("valor-nuevo")
    expect(decrypted(columns, columns.id ?? "")).toEqual(secret)
    expect(JSON.stringify(created)).not.toContain(TOKEN)
  })

  test("sends the credential with the download only when the base URL has the document's origin", async () => {
    const bearer = { kind: "bearer" as const, token: TOKEN }
    const cases = [
      { baseUrl: "https://grafana.acme.lan/api", sent: `Bearer ${TOKEN}` },
      { baseUrl: "https://otra.example/api", sent: null },
      { baseUrl: null, sent: null },
    ]
    for (const each of cases) {
      fakeDb.queue("select", [])
      fakeDb.queue("insert", [openApiRow()], [credentialRow()])
      const { options, sent } = serves(DOCUMENT)

      await openApiHandler.create({
        context,
        input: { ...create, baseUrl: each.baseUrl, credential: bearer },
        options,
      })

      expect(sent[0]?.headers.get("authorization")).toBe(each.sent)
    }
  })

  test("a 401 without the credential sent says to set the base URL", async () => {
    fakeDb.queue("select", [])
    const { options } = download(() => new Response("no", { status: 401 }))

    const creating = openApiHandler.create({
      context,
      input: { ...create, credential: { kind: "bearer", token: TOKEN } },
      options,
    })

    await expect(creating).rejects.toThrow("escribe la URL base")
  })
})

describe("openApi.update", () => {
  test("another user's API is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, description: "otra" },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a new spec URL whose download fails changes nothing", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    const { options } = download(() => new Response("no", { status: 404 }))

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, specUrl: "https://nuevo.example/openapi.json" },
        options,
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("removing the base URL of an API whose document has no server is refused", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow({ baseUrl: "https://x.example", serverUrl: null }))
    )

    await expectErrorCode(
      openApiHandler.update({ context, input: { id: API_ID, baseUrl: null } }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("renaming onto a name shared with one of its organizations is CONFLICT", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow(), null, [equipo]))
    fakeDb.queue("select", [], [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, name: "metricas" },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("changing only the description leaves the credential alone", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow())
    )
    fakeDb.queue("update", [openApiRow()])

    const updated = await openApiHandler.update({
      context,
      input: { id: API_ID, description: "Paneles" },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({
      description: "Paneles",
      updatedAt: expect.any(Date),
    })
    expect(fakeDb.calls("update")).toHaveLength(1)
    expect(updated.credential).toMatchObject({ kind: "bearer" })
  })

  test("a credential update without its token keeps the stored one", async () => {
    const stored = credentialRow({
      kind: "header",
      headerName: "X-Api-Key",
      value: "valor-guardado",
    })
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow(), stored))
    fakeDb.queue("update", [openApiRow()], [stored])

    await openApiHandler.update({
      context,
      input: {
        id: API_ID,
        credential: { kind: "header", headerName: "X-Token" },
      },
    })

    const columns = written(fakeDb.calls("update")[1], "set")
    expect(decrypted(columns, CREDENTIAL_ID)).toEqual({
      kind: "header",
      headerName: "X-Token",
      value: "valor-guardado",
    })
  })

  test("a new or changed kind needs all its parts: BAD_REQUEST and nothing is written", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow())
    )

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, credential: { kind: "basic", username: "ana" } },
      }),
      "BAD_REQUEST"
    )
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, credential: { kind: "bearer" } },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("adds a credential to an API that had none", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    fakeDb.queue("update", [openApiRow()])
    fakeDb.queue("insert", [credentialRow()])

    await openApiHandler.update({
      context,
      input: { id: API_ID, credential: { kind: "bearer", token: TOKEN } },
    })

    const columns = written(fakeDb.calls("insert")[0], "values")
    expect(columns.apiId).toBe(API_ID)
    expect(decrypted(columns, columns.id ?? "")).toEqual({
      kind: "bearer",
      token: TOKEN,
    })
  })

  test("null removes the credential", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow())
    )
    fakeDb.queue("update", [openApiRow()])
    fakeDb.queue("delete", [])

    const updated = await openApiHandler.update({
      context,
      input: { id: API_ID, credential: null },
    })

    expect(fakeDb.calls("delete")).toHaveLength(1)
    expect(updated.credential).toBeNull()
  })
})

describe("openApi.refresh", () => {
  test("a failed download keeps the document and records the error", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    fakeDb.queue("update", [openApiRow()])
    const { options } = download(() => new Response("no", { status: 503 }))

    await openApiHandler.refresh({ context, input: { id: API_ID }, options })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    const set = z
      .object({
        document: z.unknown().optional(),
        fetchError: z.string(),
        fetchErrorAt: z.date(),
      })
      .parse(stepArgs(update, "set")[0])
    expect(set.document).toBeUndefined()
    expect(set.fetchError).toBe("La dirección del documento respondió 503")
  })

  test("sends the stored credential to the API's own origin and clears the error", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(
        openApiRow({
          specUrl: SPEC_URL,
          serverUrl: "https://grafana.acme.lan/api",
          fetchError: "antes",
        }),
        credentialRow()
      )
    )
    fakeDb.queue("update", [openApiRow()])
    const { options, sent } = serves(DOCUMENT)

    await openApiHandler.refresh({ context, input: { id: API_ID }, options })

    expect(sent[0]?.headers.get("authorization")).toBe(`Bearer ${TOKEN}`)
    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toMatchObject({
      operationCount: 2,
      fetchError: null,
      fetchErrorAt: null,
    })
  })
})

describe("openApi.delete", () => {
  test("another user's API is NOT_FOUND", async () => {
    fakeDb.queue("delete", [])

    await expectErrorCode(
      openApiHandler.delete({ context, input: { id: API_ID } }),
      "NOT_FOUND"
    )
  })
})

describe("openApi.operations", () => {
  test("lists an own API's operations and accepts an API key", async () => {
    fakeDb.queue("query.openApi.findFirst", openApiRow({ document: DOCUMENT }))

    const listed = await call(
      openApiRouter.operations,
      { id: API_ID },
      { context: apiKeyContext() }
    )

    expect(listed.operations.map((each) => each.id)).toEqual([
      "getDashboardByUid",
      "search",
    ])
  })

  test("an API neither own nor shared is NOT_FOUND", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)
    fakeDb.queue("select", [])

    await expectErrorCode(
      openApiHandler.operations({ context, input: { id: API_ID } }),
      "NOT_FOUND"
    )
  })
})

describe("openApi.share", () => {
  test("an organization the owner isn't in is NOT_FOUND and the sharing stays", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      openApiHandler.share({
        context,
        input: { id: API_ID, organizationIds: ["ajena"] },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
  })

  test("a name another API already shares with the organization is CONFLICT", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      openApiHandler.share({
        context,
        input: { id: API_ID, organizationIds: ["org-equipo"] },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
  })

  test("replaces the shares in one transaction", async () => {
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow()))
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [])
    fakeDb.queue("delete", [])
    fakeDb.queue("insert", [])

    const shared = await openApiHandler.share({
      context,
      input: { id: API_ID, organizationIds: ["org-equipo"] },
    })

    expect(fakeDb.calls("transaction")).toHaveLength(1)
    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual([
      { apiId: API_ID, organizationId: "org-equipo" },
    ])
    expect(shared.organizations.map((each) => each.slug)).toEqual([
      "equipo-docs",
    ])
  })
})

describe("custom keys", () => {
  test("a custom key stores where each part goes in the clear and every value encrypted", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()], [credentialRow(KOMODO_KEY)])
    const { options } = serves(DOCUMENT)

    await openApiHandler.create({
      context,
      input: { ...create, credential: KOMODO_KEY },
      options,
    })

    const columns = written(fakeDb.calls("insert")[1], "values")
    expect(columns.parts).toEqual([
      { location: "header", name: "X-Api-Key" },
      { location: "header", name: "X-Api-Secret" },
    ])
    expect(JSON.stringify(columns)).not.toContain("secreto-largo")
    expect(decrypted(columns, columns.id ?? "")).toEqual(KOMODO_KEY)
  })

  test("adding a part keeps the stored values of the others", async () => {
    const stored = credentialRow(KOMODO_KEY)
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow(), stored))
    fakeDb.queue("update", [openApiRow()], [stored])

    await openApiHandler.update({
      context,
      input: {
        id: API_ID,
        credential: {
          kind: "custom",
          parts: [
            { location: "header", name: "x-api-key" },
            { location: "header", name: "X-Api-Secret" },
            { location: "query", name: "org", value: "acme-org" },
          ],
        },
      },
    })

    const columns = written(fakeDb.calls("update")[1], "set")
    expect(decrypted(columns, CREDENTIAL_ID)).toEqual({
      kind: "custom",
      parts: [
        { location: "header", name: "x-api-key", value: "clave-larga" },
        { location: "header", name: "X-Api-Secret", value: "secreto-largo" },
        { location: "query", name: "org", value: "acme-org" },
      ],
    })
  })

  test("a part without a value and none stored is BAD_REQUEST and nothing is written", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow(KOMODO_KEY))
    )

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: {
          id: API_ID,
          credential: {
            kind: "custom",
            parts: [{ location: "header", name: "X-Otra" }],
          },
        },
      }),
      "BAD_REQUEST"
    )
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow())
    )

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: {
          id: API_ID,
          credential: {
            kind: "custom",
            parts: [{ location: "header", name: "X-Api-Key" }],
          },
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("an update that only changes the key still writes the API row", async () => {
    const stored = credentialRow()
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow(), stored))
    fakeDb.queue("update", [openApiRow()], [stored])

    await openApiHandler.update({
      context,
      input: {
        id: API_ID,
        credential: { kind: "bearer", token: "otro-token" },
      },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({ updatedAt: expect.any(Date) })
    const columns = written(fakeDb.calls("update")[1], "set")
    expect(decrypted(columns, CREDENTIAL_ID)).toEqual({
      kind: "bearer",
      token: "otro-token",
    })
  })
})

describe("read tags", () => {
  test("stores read tags the document has", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()])
    const { options } = serves(RPC_DOCUMENT)

    await openApiHandler.create({
      context,
      input: { ...create, readTags: ["read"] },
      options,
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toMatchObject({ readTags: ["read"] })
  })

  test("a tag the document doesn't have is BAD_REQUEST naming it, and nothing is stored", async () => {
    fakeDb.queue("select", [])
    const { options } = serves(RPC_DOCUMENT)

    const creating = openApiHandler.create({
      context,
      input: { ...create, readTags: ["lectura"] },
      options,
    })

    await expectErrorCode(creating, "BAD_REQUEST")
    await expect(creating).rejects.toThrow("lectura")
    expect(fakeDb.calls("insert")).toEqual([])

    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow({ document: RPC_DOCUMENT }))
    )
    await expectErrorCode(
      openApiHandler.update({
        context,
        input: { id: API_ID, readTags: ["lectura"] },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a refresh drops the read tags the new document lost", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(
        openApiRow({ document: RPC_DOCUMENT, readTags: ["read", "execute"] })
      )
    )
    fakeDb.queue("update", [openApiRow()])
    const { options } = serves({
      ...RPC_DOCUMENT,
      paths: { "/read/ListServers": RPC_DOCUMENT.paths["/read/ListServers"] },
    })

    await openApiHandler.refresh({ context, input: { id: API_ID }, options })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toMatchObject({ readTags: ["read"] })
  })

  test("operations say which count as reading", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      openApiRow({ document: RPC_DOCUMENT, readTags: ["read"] })
    )

    const listed = await openApiHandler.operations({
      context,
      input: { id: API_ID },
    })

    expect(listed.operations.map((each) => [each.id, each.reading])).toEqual([
      ["deploy", false],
      ["list_servers", true],
    ])
  })
})

describe("openApi.document", () => {
  const text = "openapi: 3.1.0"

  test("another user's API is NOT_FOUND", async () => {
    fakeDb.queue("query.openApi.findFirst", undefined)

    await expectErrorCode(
      openApiHandler.document({ context, input: { id: API_ID } }),
      "NOT_FOUND"
    )
  })

  test("returns the written text and accepts an API key", async () => {
    fakeDb.queue("query.openApi.findFirst", {
      ...openApiRow({ specUrl: null }),
      writtenDocument: { text },
    })

    expect(
      await call(
        openApiRouter.document,
        { id: API_ID },
        { context: apiKeyContext() }
      )
    ).toEqual({ text })
  })
})

describe("an oauth2 credential", () => {
  const TOKEN_URL =
    "https://grafana.acme.lan/realms/master/protocol/openid-connect/token"
  const CLIENT_SECRET = "secreto-del-client"
  const oauth2 = {
    kind: "oauth2" as const,
    tokenUrl: TOKEN_URL,
    clientId: "colofon",
    clientSecret: CLIENT_SECRET,
    scope: null,
    clientAuth: "body" as const,
  }

  test("is shown by its client and token URL, never its secret", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()], [credentialRow(oauth2)])
    const { options } = serves(DOCUMENT)

    const created = await openApiHandler.create({
      context,
      input: { ...create, credential: oauth2 },
      options,
    })

    expect(created.credential).toMatchObject({
      kind: "oauth2",
      username: null,
      clientId: "colofon",
      tokenUrl: TOKEN_URL,
      scope: null,
      clientAuth: "body",
    })
    expect(JSON.stringify(created)).not.toContain(CLIENT_SECRET)
  })

  test("the download to the API's origin asks for the token and carries it", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [openApiRow()], [credentialRow(oauth2)])
    const { options, sent } = download(
      () => new Response(JSON.stringify(DOCUMENT))
    )
    options.fetch = async (url, init) => {
      sent.push({ url, headers: new Headers(init.headers) })
      if (url === TOKEN_URL) {
        return Response.json({ access_token: "token-1", expires_in: 60 })
      }
      return new Response(JSON.stringify(DOCUMENT))
    }

    await openApiHandler.create({
      context,
      input: {
        ...create,
        baseUrl: "https://grafana.acme.lan/api",
        credential: oauth2,
      },
      options,
    })

    expect(sent.map((each) => each.url)).toEqual([TOKEN_URL, SPEC_URL])
    expect(sent[1]?.headers.get("authorization")).toBe("Bearer token-1")
  })

  test("a token the download can't get is refused in Spanish", async () => {
    fakeDb.queue("select", [])
    const { options } = download(() =>
      Response.json({ error: "invalid_client" }, { status: 401 })
    )

    const creating = openApiHandler.create({
      context,
      input: {
        ...create,
        baseUrl: "https://grafana.acme.lan/api",
        credential: oauth2,
      },
      options,
    })

    await expect(creating).rejects.toThrow(
      "La URL del token rechazó el client (401: invalid_client)"
    )
  })

  test("a new token URL without the secret is BAD_REQUEST and nothing is written", async () => {
    fakeDb.queue(
      "query.openApi.findFirst",
      owned(openApiRow(), credentialRow(oauth2))
    )

    await expectErrorCode(
      openApiHandler.update({
        context,
        input: {
          id: API_ID,
          credential: {
            kind: "oauth2",
            tokenUrl: "https://otro.example/token",
          },
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("an edit without the secret keeps the stored one on the same token URL", async () => {
    const stored = credentialRow(oauth2)
    fakeDb.queue("query.openApi.findFirst", owned(openApiRow(), stored))
    fakeDb.queue("update", [openApiRow()], [stored])

    await openApiHandler.update({
      context,
      input: { id: API_ID, credential: { kind: "oauth2", scope: "openid" } },
    })

    const columns = written(fakeDb.calls("update")[1], "set")
    expect(decrypted(columns, CREDENTIAL_ID)).toEqual({
      ...oauth2,
      scope: "openid",
    })
  })
})
