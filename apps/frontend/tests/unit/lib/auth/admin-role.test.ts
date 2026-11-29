import { describe, expect, test } from "bun:test"
import { isAdminUser } from "@/lib/auth/admin-role"

describe("isAdminUser", () => {
  test("is true for a user with the admin role", () => {
    expect(isAdminUser({ id: "u1", role: "admin" })).toBe(true)
  })

  test("is false for any other role or none", () => {
    expect(isAdminUser({ id: "u1", role: "user" })).toBe(false)
    expect(isAdminUser({ id: "u1" })).toBe(false)
  })

  test("is false when nobody is signed in", () => {
    expect(isAdminUser(null)).toBe(false)
    expect(isAdminUser(undefined)).toBe(false)
  })
})
