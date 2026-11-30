import { describe, expect, test } from "bun:test"
import { groupByDay } from "@/features/profile/notices/model/notice-days"
import { formatDayHeader, formatDayLabel } from "@/lib/format/date-time"

function at(day: number, hour: number): { createdAt: string } {
  return { createdAt: new Date(2026, 10, day, hour).toISOString() }
}

describe("groupByDay", () => {
  test("keeps consecutive notices of one local day together, in order", () => {
    const items = [at(30, 20), at(30, 9), at(29, 18), at(27, 8), at(27, 7)]
    const days = groupByDay(items, (item) => item.createdAt)
    expect(days.map((day) => day.items)).toEqual([
      [items[0], items[1]],
      [items[2]],
      [items[3], items[4]],
    ])
  })

  test("heads each day with its capitalized day label", () => {
    const item = at(27, 8)
    const [day] = groupByDay([item], (each) => each.createdAt)
    expect(day?.heading).toBe(formatDayHeader(formatDayLabel(item.createdAt)))
  })

  test("an empty list has no days", () => {
    expect(
      groupByDay([], (item: { createdAt: string }) => item.createdAt)
    ).toEqual([])
  })
})
