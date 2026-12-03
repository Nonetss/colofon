import { beforeEach, describe, expect, test } from "bun:test"
import {
  allows,
  apiKeyIdOf,
  loadRequestApiKey,
  ownedRowReaches,
  ownRowsOf,
  reachesOrganization,
  viewerOf,
} from "#shared/api-keys/request"
import {
  isLimited,
  scopeAllows,
  scopeFromMetadata,
  unlimitedScope,
} from "#shared/api-keys/scope"
import {
  apiKeyContext,
  limitedScope,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"

const limited = limitedScope({ permissions: ["ssh:run"] })
const closed = { organizations: [], personal: false, permissions: [] }

beforeEach(() => fakeDb.reset())

describe("scopeFromMetadata", () => {
  test("a key without metadata or without a scope is unlimited", () => {
    expect(scopeFromMetadata(null)).toEqual(unlimitedScope())
    // What Better Auth stores for a key created without metadata.
    expect(scopeFromMetadata("null")).toEqual(unlimitedScope())
    expect(scopeFromMetadata(JSON.stringify({ note: "x" }))).toEqual(
      unlimitedScope()
    )
  })

  test("reads a scope stored as JSON text, once or twice stringified", () => {
    const once = JSON.stringify({ scope: limited })
    expect(scopeFromMetadata(once)).toEqual(limited)
    expect(scopeFromMetadata(JSON.stringify(once))).toEqual(limited)
    expect(scopeFromMetadata({ scope: limited })).toEqual(limited)
  })

  test("a key limited to organizations has no personal resources, whatever it stored", () => {
    const stored = { ...limited, personal: true }
    expect(scopeFromMetadata({ scope: stored })).toEqual(limited)
    expect(
      scopeFromMetadata({ scope: { ...stored, organizations: null } }).personal
    ).toBe(true)
  })

  test("a scope that can't be read closes the key instead of widening it", () => {
    expect(scopeFromMetadata("{not json")).toEqual(closed)
    expect(
      scopeFromMetadata({ scope: { ...limited, permissions: ["root"] } })
    ).toEqual(closed)
  })
})

describe("isLimited and scopeAllows", () => {
  test("only the unlimited scope is not limited", () => {
    expect(isLimited(unlimitedScope())).toBe(false)
    expect(isLimited({ ...unlimitedScope(), personal: false })).toBe(true)
    expect(isLimited({ ...unlimitedScope(), organizations: [] })).toBe(true)
    expect(isLimited({ ...unlimitedScope(), permissions: [] })).toBe(true)
  })

  test("null permissions allow everything, a list only what it holds", () => {
    expect(scopeAllows(unlimitedScope(), "notices:send")).toBe(true)
    expect(scopeAllows(limited, "ssh:run")).toBe(true)
    expect(scopeAllows(limited, "ssh:manage")).toBe(false)
  })
})

describe("loadRequestApiKey", () => {
  test("reads the key's scope from its row", async () => {
    fakeDb.queue("query.apikey.findFirst", {
      id: "key-1",
      metadata: JSON.stringify({ scope: limited }),
    })
    expect(await loadRequestApiKey("key-1")).toEqual({
      id: "key-1",
      scope: limited,
    })
  })

  test("a key that is gone reaches only the documentation", async () => {
    fakeDb.queue("query.apikey.findFirst", undefined)
    expect(await loadRequestApiKey("key-1")).toEqual({
      id: "key-1",
      scope: closed,
    })
  })
})

describe("the request's scope", () => {
  test("a browser session reaches everything and has no key id", () => {
    const context = userContext()
    expect(allows(context, "admin")).toBe(true)
    expect(apiKeyIdOf(context)).toBeNull()
    expect(viewerOf(context)).toEqual({
      userId: "user-id",
      organizations: null,
      personal: true,
    })
  })

  test("a limited key's viewer carries its organizations", () => {
    const context = apiKeyContext(limited)
    expect(allows(context, "ssh:run")).toBe(true)
    expect(allows(context, "notices:send")).toBe(false)
    expect(apiKeyIdOf(context)).toBe("key-1")
    const viewer = viewerOf(context)
    expect(viewer).toEqual({
      userId: "user-id",
      organizations: ["org-a"],
      personal: false,
    })
    expect(reachesOrganization(viewer, "org-a")).toBe(true)
    expect(reachesOrganization(viewer, "org-b")).toBe(false)
  })
})

describe("ownedRowReaches", () => {
  const shares = [{ organizationId: "org-a" }]

  test("with personal resources every own resource is reached", () => {
    const viewer = { userId: "u", organizations: [], personal: true }
    expect(ownedRowReaches(viewer, [])).toBe(true)
  })

  test("without them, only those shared with an organization in scope", () => {
    const viewer = { userId: "u", organizations: ["org-a"], personal: false }
    expect(ownedRowReaches(viewer, shares)).toBe(true)
    expect(ownedRowReaches(viewer, [{ organizationId: "org-b" }])).toBe(false)
    expect(ownedRowReaches(viewer, [])).toBe(false)
  })
})

describe("ownRowsOf", () => {
  test("lists the viewer's own rows only with personal resources on", () => {
    const rows = [{ id: "a" }]
    expect(
      ownRowsOf({ userId: "u", organizations: null, personal: true }, rows)
    ).toEqual(rows)
    expect(
      ownRowsOf({ userId: "u", organizations: null, personal: false }, rows)
    ).toEqual([])
  })
})
