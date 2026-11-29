import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, renderHook } from "@testing-library/react"
import { useSearchRows } from "@/hooks/search/use-search-rows"

afterEach(() => {
  cleanup()
})

const rows = [{ name: "web" }, { name: "db" }]
const textsOf = (row: { name: string }) => [row.name]

describe("useSearchRows", () => {
  test("filters the rows and keeps the result between renders", () => {
    const { result, rerender } = renderHook(
      ({ query }) => useSearchRows(rows, query, textsOf),
      { initialProps: { query: "web" } }
    )
    const first = result.current
    expect(first).toEqual([{ name: "web" }])

    rerender({ query: "web" })
    expect(result.current).toBe(first)

    rerender({ query: "" })
    expect(result.current).toBe(rows)
  })
})
