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
