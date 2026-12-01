import { describe, expect, test } from "bun:test"
import { openApiInput } from "#v1/openapi/input"

const base = {
  name: "komodo",
  specUrl: "https://komodo.acme.lan/docs",
}

function createWith(credential: unknown) {
  return openApiInput.create.safeParse({ ...base, credential })
}

describe("custom credential input", () => {
  test("accepts headers and query parameters, each with its value", () => {
    const parsed = createWith({
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: "clave" },
        { location: "header", name: "X-Api-Secret", value: "secreto" },
        { location: "query", name: "org", value: "acme" },
      ],
    })

    expect(parsed.success).toBe(true)
  })

  test("refuses a forbidden header", () => {
    const parsed = createWith({
      kind: "custom",
      parts: [{ location: "header", name: "Host", value: "x" }],
    })

    expect(parsed.success).toBe(false)
  })

  test("refuses a query name with = in it", () => {
    const parsed = createWith({
      kind: "custom",
      parts: [{ location: "query", name: "a=b", value: "x" }],
    })

    expect(parsed.success).toBe(false)
  })

  test("refuses the same header twice, ignoring case", () => {
    const parsed = createWith({
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: "a" },
        { location: "header", name: "x-api-key", value: "b" },
      ],
    })

    expect(parsed.success).toBe(false)
  })

  test("allows a header and a query parameter with the same name", () => {
    const parsed = createWith({
      kind: "custom",
      parts: [
        { location: "header", name: "key", value: "a" },
        { location: "query", name: "key", value: "b" },
      ],
    })

    expect(parsed.success).toBe(true)
  })

  test("refuses no parts and more than ten", () => {
    const eleven = Array.from({ length: 11 }, (_, index) => ({
      location: "header",
      name: `X-Part-${index}`,
      value: "v",
    }))

    expect(createWith({ kind: "custom", parts: [] }).success).toBe(false)
    expect(createWith({ kind: "custom", parts: eleven }).success).toBe(false)
  })

  test("needs every value on create, but not on update", () => {
    const parts = [{ location: "header", name: "X-Api-Key" }]

    expect(createWith({ kind: "custom", parts }).success).toBe(false)
    expect(
      openApiInput.update.safeParse({
        id: "00000000-0000-4000-8000-0000000000b1",
        credential: { kind: "custom", parts },
      }).success
    ).toBe(true)
  })
})

describe("read tags input", () => {
  test("defaults to none on create", () => {
    const parsed = openApiInput.create.parse(base)

    expect(parsed.readTags).toEqual([])
  })

  test("refuses repeated tags and more than twenty", () => {
    const many = Array.from({ length: 21 }, (_, index) => `tag-${index}`)

    expect(
      openApiInput.create.safeParse({ ...base, readTags: ["read", "read"] })
        .success
    ).toBe(false)
    expect(
      openApiInput.create.safeParse({ ...base, readTags: many }).success
    ).toBe(false)
  })
})

describe("the document's source", () => {
  const id = "00000000-0000-4000-8000-0000000000b1"
  const document = "openapi: 3.1.0"
  const specUrl = "https://api.example/openapi.json"

  test("a new API takes the document or its URL", () => {
    expect(
      openApiInput.create.safeParse({ name: "otf", document }).success
    ).toBe(true)
    expect(
      openApiInput.create.safeParse({ name: "otf", specUrl }).success
    ).toBe(true)
  })

  test("a new API needs one of them, and not both", () => {
    expect(openApiInput.create.safeParse({ name: "otf" }).success).toBe(false)
    expect(
      openApiInput.create.safeParse({ name: "otf", specUrl, document }).success
    ).toBe(false)
  })

  test("an update takes at most one", () => {
    expect(openApiInput.update.safeParse({ id }).success).toBe(true)
    expect(openApiInput.update.safeParse({ id, document }).success).toBe(true)
    expect(
      openApiInput.update.safeParse({ id, specUrl, document }).success
    ).toBe(false)
  })
})

describe("oauth2 credential input", () => {
  const client = {
    kind: "oauth2" as const,
    tokenUrl:
      "https://sso.acme.lan/realms/master/protocol/openid-connect/token",
    clientId: "colofon",
    clientSecret: "secreto",
  }

  test("defaults to no scope and the client in the body", () => {
    const parsed = createWith(client)

    expect(parsed.data?.credential).toEqual({
      ...client,
      scope: null,
      clientAuth: "body",
    })
  })

  test("takes space-separated scopes and refuses quotes, double spaces or another authentication", () => {
    expect(createWith({ ...client, scope: "openid roles" }).success).toBe(true)
    expect(createWith({ ...client, scope: 'openid "x"' }).success).toBe(false)
    expect(createWith({ ...client, scope: "openid  roles" }).success).toBe(
      false
    )
    expect(createWith({ ...client, clientAuth: "jwt" }).success).toBe(false)
  })

  test("needs an http(s) token URL and the secret on create, not on update", () => {
    expect(createWith({ ...client, tokenUrl: "ftp://sso" }).success).toBe(false)
    expect(createWith({ ...client, clientSecret: undefined }).success).toBe(
      false
    )
    expect(
      openApiInput.update.safeParse({
        id: "00000000-0000-4000-8000-0000000000b1",
        credential: { kind: "oauth2", scope: null },
      }).success
    ).toBe(true)
  })
})
