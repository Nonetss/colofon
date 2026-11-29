import { describe, expect, test } from "bun:test"
import { matchesText, searchRows } from "@/lib/search/text-search"

describe("matchesText", () => {
  test("a blank query matches anything", () => {
    expect(matchesText(["web"], "")).toBe(true)
    expect(matchesText([], "   ")).toBe(true)
  })

  test("ignores case and accents on both sides", () => {
    expect(matchesText(["Producción"], "produccion")).toBe(true)
    expect(matchesText(["produccion"], "PRODUCCIÓN")).toBe(true)
  })

  test("needs every word, each in any of the texts", () => {
    const texts = ["web-1", "Producción", null]
    expect(matchesText(texts, "prod web")).toBe(true)
    expect(matchesText(texts, "prod db")).toBe(false)
  })

  test("a word never matches across two texts", () => {
    expect(matchesText(["web", "prod"], "webprod")).toBe(false)
  })
})

describe("searchRows", () => {
  const rows = [{ name: "web" }, { name: "db" }]
  const textsOf = (row: { name: string }) => [row.name]

  test("keeps the same list while the query is blank", () => {
    expect(searchRows(rows, " ", textsOf)).toBe(rows)
  })

  test("keeps the matching rows in their order", () => {
    expect(searchRows(rows, "d", textsOf)).toEqual([{ name: "db" }])
    expect(searchRows(rows, "nada", textsOf)).toEqual([])
  })
})
