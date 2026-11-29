import { describe, expect, test } from "bun:test"
import { applicationOf } from "#v1/openapi/credential/secret"
import {
  type DownloadOptions,
  downloadDocument,
  effectiveBaseUrl,
  readDocument,
  serverUrlOf,
} from "#v1/openapi/document/read"

const SPEC_URL = "https://api.tiempo.example/openapi.json"

type Sent = { url: string; headers: Headers; redirect: string | undefined }

/** Download options whose fetch answers `responses` in order. */
function fakeFetch(...responses: Response[]) {
  const sent: Sent[] = []
  const options: DownloadOptions = {
    fetch: async (url, init) => {
      sent.push({
        url,
        headers: new Headers(init.headers),
        redirect: init.redirect,
      })
      const next = responses.shift()
      if (next === undefined) throw new Error("no response queued")
      return next
    },
    timeoutMs: 1000,
    maxBytes: 1024,
    maxRedirects: 2,
  }
  return { options, sent }
}

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } })
}

const bearer = applicationOf({ kind: "bearer", token: "token-largo" }, "g")

describe("downloadDocument", () => {
  test("returns the body of a 2xx answer", async () => {
    const { options, sent } = fakeFetch(new Response('{"openapi":"3.1.0"}'))

    expect(await downloadDocument(SPEC_URL, null, options)).toEqual({
      ok: true,
      text: '{"openapi":"3.1.0"}',
    })
    expect(sent[0]?.redirect).toBe("manual")
    expect(sent[0]?.headers.get("authorization")).toBeNull()
  })

  test("follows redirects without a credential, up to the limit", async () => {
    const { options, sent } = fakeFetch(
      redirectTo("/v2/openapi.json"),
      new Response("{}")
    )

    expect((await downloadDocument(SPEC_URL, null, options)).ok).toBe(true)
    expect(sent[1]?.url).toBe("https://api.tiempo.example/v2/openapi.json")

    const looping = fakeFetch(
      redirectTo("/a"),
      redirectTo("/b"),
      redirectTo("/c")
    )
    const result = await downloadDocument(SPEC_URL, null, looping.options)
    expect(result).toEqual({
      ok: false,
      message: "La dirección del documento redirige más de 2 veces",
      status: 302,
    })
  })

  test("with a credential, sends it and follows no redirect", async () => {
    const { options, sent } = fakeFetch(redirectTo("https://otro.example/x"))

    const result = await downloadDocument(SPEC_URL, bearer, options)

    expect(result.ok).toBe(false)
    expect(sent).toHaveLength(1)
    expect(sent[0]?.headers.get("authorization")).toBe("Bearer token-largo")
  })

  test("a query credential goes in the URL", async () => {
    const { options, sent } = fakeFetch(new Response("{}"))
    const query = applicationOf(
      { kind: "query", paramName: "api_key", value: "valor-largo" },
      "t"
    )

    await downloadDocument(SPEC_URL, query, options)

    expect(sent[0]?.url).toBe(`${SPEC_URL}?api_key=valor-largo`)
  })

  test("a custom credential sends every header and query parameter", async () => {
    const { options, sent } = fakeFetch(new Response("{}"))
    const custom = applicationOf(
      {
        kind: "custom",
        parts: [
          { location: "header", name: "X-Api-Key", value: "clave-larga" },
          { location: "header", name: "X-Api-Secret", value: "secreto-largo" },
          { location: "query", name: "org", value: "acme" },
        ],
      },
      "k"
    )

    await downloadDocument(SPEC_URL, custom, options)

    expect(sent[0]?.headers.get("x-api-key")).toBe("clave-larga")
    expect(sent[0]?.headers.get("x-api-secret")).toBe("secreto-largo")
    expect(sent[0]?.url).toBe(`${SPEC_URL}?org=acme`)
  })

  test("an error status says which", async () => {
    const { options } = fakeFetch(new Response("no", { status: 503 }))

    expect(await downloadDocument(SPEC_URL, null, options)).toEqual({
      ok: false,
      message: "La dirección del documento respondió 503",
      status: 503,
    })
  })

  test("a body over the cap is refused", async () => {
    const { options } = fakeFetch(new Response("x".repeat(2048)))

    const result = await downloadDocument(SPEC_URL, null, options)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain("ocupa más de")
  })

  test("a failure to connect is described with the credential masked", async () => {
    const options: DownloadOptions = {
      fetch: async () => {
        throw new Error("refused token-largo")
      },
      timeoutMs: 1000,
      maxBytes: 1024,
      maxRedirects: 0,
    }

    const result = await downloadDocument(SPEC_URL, bearer, options)

    expect(result).toEqual({
      ok: false,
      message: "No se pudo descargar el documento: refused [credential:g]",
      status: null,
    })
  })
})

describe("readDocument", () => {
  test("reads a JSON OpenAPI 3.1 document with its title, version and server", () => {
    const text = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Tiempo", version: "2.0" },
      servers: [{ url: "https://api.tiempo.example/v2" }],
      paths: { "/forecast": { get: {} }, "/stations": { get: {}, post: {} } },
    })

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.read).toMatchObject({
      title: "Tiempo",
      version: "2.0",
      serverUrl: "https://api.tiempo.example/v2",
      operationCount: 3,
    })
  })

  test("drops the null characters PostgreSQL can't store, from keys and values", () => {
    const text = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "Tie\u0000mpo", version: "1\u0000" },
      servers: [{ url: "https://api.tiempo.example" }],
      paths: {
        "/fore\u0000cast": {
          get: { description: "a\u0000b", tags: ["me\u0000teo", 3, null] },
        },
      },
    })

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.read.title).toBe("Tiempo")
    expect(result.read.version).toBe("1")
    expect(result.read.document.paths).toEqual({
      "/forecast": { get: { description: "ab", tags: ["meteo", 3, null] } },
    })
  })

  test("drops them from a YAML document too", () => {
    const text = [
      'openapi: "3.1.0"',
      'info: { title: "a\\0b", version: "1" }',
      "paths: {}",
    ].join("\n")

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.read.title).toBe("ab")
  })

  test("replaces unpaired surrogates, which jsonb refuses too", () => {
    const text = JSON.stringify({
      openapi: "3.1.0",
      info: { title: "a\ud800b 😀", version: "1" },
      paths: {},
    })

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.read.title).toBe("a\ufffdb 😀")
  })

  test("a refusal that quotes the document carries no null character", () => {
    const result = readDocument('{"openapi":"4\\u0000.0"}', SPEC_URL)

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.message).toContain("4.0")
  })

  test("reads YAML", () => {
    const text = [
      "openapi: 3.0.3",
      "info: { title: Tiempo, version: '1' }",
      "paths:",
      "  /forecast:",
      "    get: {}",
    ].join("\n")

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (result.ok) expect(result.read.operationCount).toBe(1)
  })

  test("upgrades Swagger 2.0 and takes its server from host, basePath and schemes", () => {
    const text = JSON.stringify({
      swagger: "2.0",
      info: { title: "Viejo", version: "1" },
      host: "legacy.example",
      basePath: "/api",
      schemes: ["https"],
      paths: {
        "/users/{id}": {
          get: {
            parameters: [
              { name: "id", in: "path", required: true, type: "string" },
            ],
            responses: { 200: { description: "ok" } },
          },
        },
      },
    })

    const result = readDocument(text, SPEC_URL)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.read.serverUrl).toBe("https://legacy.example/api")
    expect(result.read.document.openapi).toStartWith("3.1")
    expect(result.read.operationCount).toBe(1)
  })

  test("reads a document embedded in a reference page", () => {
    const document = {
      openapi: "3.1.0",
      info: { title: "komodo_client", version: "2.3.3" },
      paths: { "/read/ListServers": { post: { tags: ["read"] } } },
    }
    const page = [
      "<!doctype html><html><head><title>Docs</title></head><body>",
      '<script type="application/json" id="config">{"theme":"dark"}</script>',
      `<script id="api-reference" type="application/json">${JSON.stringify(document)}</script>`,
      '<script src="https://cdn.example/scalar.js"></script>',
      "</body></html>",
    ].join("\n")

    const result = readDocument(page, SPEC_URL)

    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.read.title).toBe("komodo_client")
    expect(result.read.operationCount).toBe(1)
  })

  test("refuses a page whose JSON blocks hold no document", () => {
    const page =
      '<html><script type="application/json">{"a":1}</script><script type="application/json">no json</script></html>'

    const result = readDocument(page, SPEC_URL)

    expect(result.ok).toBe(false)
  })

  test("refuses an HTML page and an unsupported version", () => {
    const html = readDocument("<html><body>Hola</body></html>", SPEC_URL)
    expect(html.ok).toBe(false)
    if (!html.ok)
      expect(html.message).toContain("no tiene un documento OpenAPI")

    const old = readDocument('{"swagger":"1.2"}', SPEC_URL)
    expect(old.ok).toBe(false)
    if (!old.ok) expect(old.message).toContain("1.2")

    const future = readDocument('{"openapi":"4.0.0"}', SPEC_URL)
    expect(future.ok).toBe(false)
    if (!future.ok) expect(future.message).toContain("4.0.0")
  })
})

describe("base URLs", () => {
  test("a relative server resolves against the spec URL and takes its variables' defaults", () => {
    expect(serverUrlOf({ servers: [{ url: "/v2" }] }, SPEC_URL)).toBe(
      "https://api.tiempo.example/v2"
    )
    expect(
      serverUrlOf(
        {
          servers: [
            {
              url: "https://{region}.tiempo.example/{version}",
              variables: {
                region: { default: "eu" },
                version: { default: "v3" },
              },
            },
          ],
        },
        SPEC_URL
      )
    ).toBe("https://eu.tiempo.example/v3")
  })

  test("no server, or one that isn't http(s), is none", () => {
    expect(serverUrlOf({}, SPEC_URL)).toBeNull()
    expect(serverUrlOf({ servers: [{ url: "ftp://x/" }] }, SPEC_URL)).toBeNull()
  })

  test("the API's own base URL wins over the document's", () => {
    expect(
      effectiveBaseUrl({ baseUrl: "https://a.example", serverUrl: "https://b" })
    ).toBe("https://a.example")
    expect(effectiveBaseUrl({ baseUrl: null, serverUrl: "https://b" })).toBe(
      "https://b"
    )
  })
})

describe("a written document", () => {
  const written = (url: string) =>
    JSON.stringify({
      openapi: "3.1.0",
      info: { title: "OTF", version: "1" },
      servers: [{ url }],
      paths: { "/ping": { get: {} } },
    })

  test("keeps an absolute server", () => {
    const result = readDocument(written("https://otf.example/api/v2"), null)

    expect(result.ok && result.read.serverUrl).toBe(
      "https://otf.example/api/v2"
    )
  })

  test("a relative server has nothing to resolve against", () => {
    const result = readDocument(written("/api/v2"), null)

    expect(result.ok && result.read.serverUrl).toBeNull()
  })

  test("a text that is not OpenAPI is refused without speaking of an address", () => {
    expect(readDocument("hola", null)).toEqual({
      ok: false,
      message:
        "El texto no es un documento OpenAPI (JSON o YAML con `openapi` o `swagger`)",
    })
  })
})

describe("an unverified certificate", () => {
  const INSECURE = { rejectUnauthorized: false }

  /** What each fetch of a download received as TLS options. */
  async function tlsOf(unverified: boolean | undefined) {
    const seen: unknown[] = []
    const answers = [
      new Response(null, {
        status: 302,
        headers: { location: "https://otro.example/openapi.json" },
      }),
      new Response("{}"),
    ]
    await downloadDocument(SPEC_URL, null, {
      fetch: async (_url, init) => {
        seen.push(init.tls)
        const next = answers.shift()
        if (next === undefined) throw new Error("no response queued")
        return next
      },
      timeoutMs: 1000,
      maxBytes: 1024,
      maxRedirects: 1,
      unverified,
    })
    return seen
  }

  test("is accepted on the spec URL's origin only", async () => {
    expect(await tlsOf(true)).toEqual([INSECURE, undefined])
  })

  test("is verified unless asked otherwise", async () => {
    expect(await tlsOf(undefined)).toEqual([undefined, undefined])
  })
})
