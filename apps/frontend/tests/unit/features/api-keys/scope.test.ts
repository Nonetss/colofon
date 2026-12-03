import { describe, expect, test } from "bun:test"
import {
  type ApiKeyScope,
  draftOf,
  isLimited,
  permissionGroupsFor,
  scopeOfDraft,
  toggled,
  unlimitedDraft,
} from "@/features/api-keys/manage/model/scope"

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

  test("a key limited to organizations has no personal resources", () => {
    const draft = {
      ...unlimitedDraft(),
      allOrganizations: false,
      organizationIds: ["org-a"],
    }
    expect(draft.personal).toBe(true)
    expect(scopeOfDraft(draft).personal).toBe(false)
    expect(
      draftOf({ organizations: ["org-a"], personal: true, permissions: null })
        .personal
    ).toBe(false)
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
