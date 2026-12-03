import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { auth } from "@nonete/auth"
import { memberRow, organizationRow } from "@nonete/db/testing"
import { type KeyPermission, unlimitedScope } from "#shared/api-keys/scope"
import { listedApiKey, listedApiKeys } from "#tests/fixtures/auth"
import {
  adminContext,
  limitedScope,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import { apiKeyHandler } from "#v1/api-key/handler"
import { apiKeyInput } from "#v1/api-key/input"
import { apiKeyRouter } from "#v1/api-key/router"

const listApiKeys = spyOn(auth.api, "listApiKeys")
const createApiKey = spyOn(auth.api, "createApiKey")
const updateApiKey = spyOn(auth.api, "updateApiKey")

const scope = limitedScope({ permissions: ["notices:read"] })

function membershipOf(organizationId: string) {
  return {
    ...memberRow({ organizationId, userId: "user-id" }),
    organization: organizationRow({ id: organizationId }),
  }
}

beforeEach(() => fakeDb.reset())

afterEach(() => {
  listApiKeys.mockReset()
  createApiKey.mockReset()
  updateApiKey.mockReset()
})

describe("apiKey.list", () => {
  test("serializes dates as ISO strings or null", async () => {
    listApiKeys.mockResolvedValue(
      listedApiKeys([
        listedApiKey({ expiresAt: new Date("2026-02-01T00:00:00.000Z") }),
        listedApiKey({ id: "key-2" }),
      ])
    )

    const items = await apiKeyHandler.list({ context: userContext() })

    expect(items[0]).toEqual({
      id: "key-1",
      name: "CI deploy",
      start: "sk_ab",
      prefix: "sk_",
      enabled: true,
      expiresAt: "2026-02-01T00:00:00.000Z",
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
      scope: unlimitedScope(),
    })
    expect(items[1]?.expiresAt).toBeNull()
  })

  test("returns each key's scope from its metadata", async () => {
    listApiKeys.mockResolvedValue(
      listedApiKeys([listedApiKey({ metadata: { scope } })])
    )

    const [item] = await apiKeyHandler.list({ context: userContext() })

    expect(item?.scope).toEqual(scope)
  })
})

describe("apiKey.create", () => {
  test("serializes every date field Better Auth returns", async () => {
    const lastRequest = new Date("2026-01-05T08:00:00.000Z")
    createApiKey.mockResolvedValue({
      ...listedApiKey({ lastRequest }),
      key: "sk_secret",
    })

    const created = await apiKeyHandler.create({
      context: userContext(),
      input: { name: "CI deploy", expiresIn: 3600 },
    })

    expect(createApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { configId: "default", name: "CI deploy", expiresIn: 3600 },
      })
    )
    expect(created).toMatchObject({
      key: "sk_secret",
      lastRefillAt: null,
      lastRequest: "2026-01-05T08:00:00.000Z",
      expiresAt: null,
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
    })
  })
})

describe("apiKey.create with a scope", () => {
  test("a key limited to organizations is stored without personal resources", async () => {
    fakeDb.queue("query.member.findMany", [membershipOf("org-a")])
    createApiKey.mockResolvedValue({
      ...listedApiKey({ metadata: { scope } }),
      key: "sk_secret",
    })

    await apiKeyHandler.create({
      context: userContext(),
      input: {
        name: "Agent",
        expiresIn: null,
        scope: { ...scope, personal: true },
      },
    })

    expect(createApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ metadata: { scope } }),
      })
    )
  })

  test("stores the scope in the key's metadata and returns it", async () => {
    fakeDb.queue("query.member.findMany", [membershipOf("org-a")])
    createApiKey.mockResolvedValue({
      ...listedApiKey({ metadata: { scope } }),
      key: "sk_secret",
    })

    const created = await apiKeyHandler.create({
      context: userContext(),
      input: { name: "Agent", expiresIn: null, scope },
    })

    expect(createApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: {
          configId: "default",
          name: "Agent",
          expiresIn: null,
          metadata: { scope },
        },
      })
    )
    expect(created.scope).toEqual(scope)
  })

  test("an organization the user doesn't belong to is BAD_REQUEST and no key is made", async () => {
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      apiKeyHandler.create({
        context: userContext(),
        input: { name: "Agent", expiresIn: null, scope },
      }),
      "BAD_REQUEST"
    )
    expect(createApiKey).not.toHaveBeenCalled()
  })

  test("an admin-only permission is BAD_REQUEST for a user who isn't one", async () => {
    await expectErrorCode(
      apiKeyHandler.create({
        context: userContext(),
        input: {
          name: "Agent",
          expiresIn: null,
          scope: { ...unlimitedScope(), permissions: ["admin"] },
        },
      }),
      "BAD_REQUEST"
    )
    expect(createApiKey).not.toHaveBeenCalled()
  })

  test("an admin may give the admin-only permissions", async () => {
    createApiKey.mockResolvedValue({ ...listedApiKey(), key: "sk_secret" })
    const permissions: KeyPermission[] = ["admin", "mcp:configure"]
    const adminScope = { ...unlimitedScope(), permissions }

    await apiKeyHandler.create({
      context: adminContext(),
      input: { name: "Agent", expiresIn: null, scope: adminScope },
    })

    expect(createApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: expect.objectContaining({ metadata: { scope: adminScope } }),
      })
    )
  })
})

describe("apiKey.create without expiry", () => {
  test("passes null on so the key never expires", async () => {
    createApiKey.mockResolvedValue({ ...listedApiKey(), key: "sk_secret" })

    await apiKeyHandler.create({
      context: userContext(),
      input: { name: "Agent", expiresIn: null },
    })

    expect(createApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { configId: "default", name: "Agent", expiresIn: null },
      })
    )
  })
})

describe("apiKey.update", () => {
  test("renames the caller's key and returns it as the list shows it", async () => {
    updateApiKey.mockResolvedValue(listedApiKey({ name: "Claude Code" }))

    const updated = await apiKeyHandler.update({
      context: userContext(),
      input: { id: "key-1", name: "Claude Code" },
    })

    expect(updateApiKey).toHaveBeenCalledWith(
      expect.objectContaining({ body: { keyId: "key-1", name: "Claude Code" } })
    )
    expect(updated).toEqual({
      id: "key-1",
      name: "Claude Code",
      start: "sk_ab",
      prefix: "sk_",
      enabled: true,
      expiresAt: null,
      createdAt: "2026-01-01T10:00:00.000Z",
      updatedAt: "2026-01-01T10:00:00.000Z",
      scope: unlimitedScope(),
    })
  })

  test("changes only the scope when no name is given", async () => {
    fakeDb.queue("query.member.findMany", [membershipOf("org-a")])
    updateApiKey.mockResolvedValue(listedApiKey({ metadata: { scope } }))

    const updated = await apiKeyHandler.update({
      context: userContext(),
      input: { id: "key-1", scope },
    })

    expect(updateApiKey).toHaveBeenCalledWith(
      expect.objectContaining({
        body: { keyId: "key-1", metadata: { scope } },
      })
    )
    expect(updated.scope).toEqual(scope)
  })

  test("a scope with an organization the user left is BAD_REQUEST and nothing changes", async () => {
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      apiKeyHandler.update({
        context: userContext(),
        input: { id: "key-1", scope },
      }),
      "BAD_REQUEST"
    )
    expect(updateApiKey).not.toHaveBeenCalled()
  })

  test("needs a name or a scope", () => {
    expect(apiKeyInput.update.safeParse({ id: "key-1" }).success).toBe(false)
  })

  test("trims the name and refuses an empty one", () => {
    const parse = (name: string) =>
      apiKeyInput.update.safeParse({ id: "key-1", name })
    expect(parse("  Codex  ").data?.name).toBe("Codex")
    expect(parse("   ").success).toBe(false)
    expect(parse("x".repeat(33)).success).toBe(false)
  })
})

describe("apiKey.search", () => {
  test("matches names case-insensitively, up to the limit", async () => {
    listApiKeys.mockResolvedValue(
      listedApiKeys([
        listedApiKey({ id: "a", name: "Deploy prod" }),
        listedApiKey({ id: "b", name: "Backup" }),
        listedApiKey({ id: "c", name: "deploy staging" }),
        listedApiKey({ id: "d", name: null }),
      ])
    )

    const found = await apiKeyHandler.search({
      context: userContext(),
      input: { query: "DEPLOY", limit: 1 },
    })

    expect(found).toEqual([{ id: "a", name: "Deploy prod", prefix: "sk_" }])
  })
})

describe("apiKey access", () => {
  // Every user manages their own keys, not only administrators, but only
  // signed in: a key that could create keys would outlive its revocation.
  for (const [name, procedure] of Object.entries(apiKeyRouter)) {
    test(`${name} needs a sign-in`, () => {
      expect(procedure["~orpc"].meta.access).toBe("session")
    })
  }
})
