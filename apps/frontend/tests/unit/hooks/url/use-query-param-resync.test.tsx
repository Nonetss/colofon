import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { act, cleanup, renderHook } from "@testing-library/react"
import { useTextQueryParam } from "@/hooks/url/use-query-param"

beforeEach(() => {
  window.history.replaceState(null, "", "/crons?q=nightly")
})

afterEach(() => {
  cleanup()
})

describe("useQueryParam resync", () => {
  test("goes back to the default when the param is gone", () => {
    const { result } = renderHook(() => useTextQueryParam("q", "todo"))
    expect(result.current[0]).toBe("nightly")

    act(() => {
      window.history.replaceState(null, "", "/crons")
      window.dispatchEvent(new window.Event("popstate"))
    })

    expect(result.current[0]).toBe("todo")
  })
})
