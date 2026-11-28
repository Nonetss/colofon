import { describe, expect, test } from "bun:test"
import { getAccessMeta } from "#index"
import { organizationRouter } from "#v1/organization/router"

// What a leaked key must not reach: who belongs to which organization.

describe("organization router", () => {
  test.each(Object.entries(organizationRouter))(
    "%s needs an admin's sign-in",
    (_, procedure) => {
      expect(getAccessMeta(procedure)).toBe("admin-session")
    }
  )
})
