import { describe, expect, test } from "bun:test"
import { apiKeyName } from "@/features/api-keys/manage/model/key-name"

describe("apiKeyName", () => {
  test("is the key's name without surrounding spaces", () => {
    expect(apiKeyName({ name: "  Portátil " }, "Sin nombre")).toBe("Portátil")
  })

  test("a blank name takes the caller's fallback", () => {
    expect(apiKeyName({ name: "   " }, "Sin nombre")).toBe("Sin nombre")
  })

  test("a key without a name takes the caller's fallback", () => {
    expect(apiKeyName({ name: null }, "API key")).toBe("API key")
  })
})
