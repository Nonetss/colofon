import { describe, expect, test } from "bun:test"
import { sharedAddress } from "#shared/organizations/shares"

describe("sharedAddress", () => {
  test("puts the organization's slug before the name", () => {
    expect(sharedAddress("equipo-docs", "vortex")).toBe("equipo-docs/vortex")
  })

  test("joins every name below the organization in order", () => {
    expect(sharedAddress("equipo-docs", "web", "web-1")).toBe(
      "equipo-docs/web/web-1"
    )
  })
})
