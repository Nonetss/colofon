import { describe, expect, test } from "bun:test"
import { unwrapAuth } from "@/lib/auth-client"

describe("unwrapAuth", () => {
  test("is the data of a call that worked", async () => {
    const result = unwrapAuth(
      Promise.resolve({ data: { total: 3 }, error: null })
    )

    expect(await result).toEqual({ total: 3 })
  })

  test("throws the error of a call that failed", async () => {
    const error = { status: 403, message: "Forbidden" }
    const result = unwrapAuth(Promise.resolve({ data: null, error }))

    await expect(result).rejects.toBe(error)
  })

  test("an answer with neither data nor error is an error", async () => {
    const result = unwrapAuth(Promise.resolve({ data: null, error: null }))

    await expect(result).rejects.toThrow("without data")
  })
})
