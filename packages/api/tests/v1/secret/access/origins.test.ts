import { describe, expect, test } from "bun:test"
import { normalizeOrigin, originAllowed } from "#v1/secret/access/origins"

describe("normalizeOrigin", () => {
  test("lowercases and drops the default port and trailing slash", () => {
    expect(normalizeOrigin("HTTPS://Skylight.Example.com:443/")).toBe(
      "https://skylight.example.com"
    )
    expect(normalizeOrigin("http://vortex.acme.lan:80")).toBe(
      "http://vortex.acme.lan"
    )
  })

  test("keeps a non-default port, private addresses and wildcards", () => {
    expect(normalizeOrigin("http://10.0.0.5:3003")).toBe("http://10.0.0.5:3003")
    expect(normalizeOrigin("https://*.example.com")).toBe(
      "https://*.example.com"
    )
  })

  test.each([
    "https://vortex.acme.lan/api",
    "https://vortex.acme.lan?x=1",
    "https://vortex.acme.lan/#top",
    "https://user:pass@vortex.acme.lan",
    "ftp://vortex.acme.lan",
    "vortex.acme.lan",
    "https://a.*.example.com",
    "https://*.",
    "",
  ])("rejects %p", (input) => {
    expect(normalizeOrigin(input)).toBeNull()
  })
})

describe("originAllowed", () => {
  test("allows an equal origin and nothing else without a wildcard", () => {
    expect(
      originAllowed("https://vortex.acme.lan", "https://vortex.acme.lan")
    ).toBe(true)
    expect(
      originAllowed("https://evil.example", "https://vortex.acme.lan")
    ).toBe(false)
    expect(
      originAllowed("http://vortex.acme.lan", "https://vortex.acme.lan")
    ).toBe(false)
    expect(
      originAllowed("https://vortex.acme.lan:8443", "https://vortex.acme.lan")
    ).toBe(false)
  })

  test("a wildcard covers subdomains, not the bare host", () => {
    const allowed = "https://*.example.com"

    expect(originAllowed("https://api.example.com", allowed)).toBe(true)
    expect(originAllowed("https://a.b.example.com", allowed)).toBe(true)
    expect(originAllowed("https://example.com", allowed)).toBe(false)
    expect(originAllowed("https://evilexample.com", allowed)).toBe(false)
  })

  test("a wildcard keeps its scheme and port", () => {
    const allowed = "https://*.example.com:8443"

    expect(originAllowed("https://api.example.com:8443", allowed)).toBe(true)
    expect(originAllowed("https://api.example.com", allowed)).toBe(false)
    expect(originAllowed("http://api.example.com:8443", allowed)).toBe(false)
  })
})
