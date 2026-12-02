import { describe, expect, test } from "bun:test"
import {
  type ApiKeyScope,
  draftOf,
  isLimited,
  permissionGroupsFor,
  scopeOfDraft,
  scopeSummary,
  toggled,
  unlimitedDraft,
} from "@/features/api-keys/manage/model/scope"

const names = new Map([["org-a", "Acme"]])

describe("the scope draft", () => {
  test("the default draft is an unlimited key", () => {
    const scope = scopeOfDraft(unlimitedDraft())
    expect(scope).toEqual({
      organizations: null,
      personal: true,
      permissions: null,
    })
    expect(isLimited(scope)).toBe(false)
  })

  test("a limited scope survives a round trip through the draft", () => {
    const scope: ApiKeyScope = {
      organizations: ["org-a"],
      personal: false,
      permissions: ["ssh:run"],
    }
    expect(scopeOfDraft(draftOf(scope))).toEqual(scope)
    expect(isLimited(scope)).toBe(true)
  })

  test("ticking every organization forgets the picked ones", () => {
    const draft = { ...unlimitedDraft(), organizationIds: ["org-a"] }
    expect(scopeOfDraft(draft).organizations).toBeNull()
  })
})

describe("permissionGroupsFor", () => {
  const ids = (isAdmin: boolean) =>
    permissionGroupsFor(isAdmin).flatMap((group) =>
      group.options.map((option) => option.id)
    )

  test("hides the admin-only permissions from a user who isn't one", () => {
    expect(ids(false)).not.toContain("admin")
    expect(ids(false)).not.toContain("mcp:configure")
    expect(ids(true)).toContain("admin")
  })
})

describe("toggled", () => {
  test("adds once and removes", () => {
    expect(toggled(["a"], "a", true)).toEqual(["a"])
    expect(toggled(["a"], "b", true)).toEqual(["a", "b"])
    expect(toggled(["a", "b"], "a", false)).toEqual(["b"])
  })
})

describe("scopeSummary", () => {
  test("names the organizations and the permissions", () => {
    expect(
      scopeSummary(
        {
          organizations: ["org-a"],
          personal: false,
          permissions: ["notices:read"],
        },
        names
      )
    ).toBe(
      "Organizaciones: Acme, sin tus recursos; leer la documentación, recibir avisos."
    )
  })

  test("a key without permissions only reads the documentation", () => {
    expect(
      scopeSummary(
        { organizations: null, personal: true, permissions: [] },
        names
      )
    ).toBe(
      "Todas tus organizaciones, tus recursos; solo leer la documentación."
    )
  })

  test("an organization the user left shows by its id", () => {
    expect(
      scopeSummary(
        { organizations: ["org-x"], personal: true, permissions: null },
        names
      )
    ).toBe("Organizaciones: org-x, tus recursos; todos los permisos.")
  })
})
