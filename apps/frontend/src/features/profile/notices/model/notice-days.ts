import { formatDayHeader, formatDayLabel } from "@/lib/format/date-time"

/** A run of notices sent the same local day, under its heading. */
export interface NoticeDay<T> {
  key: string
  heading: string
  items: T[]
}

/**
 * Groups a newest-first list by the local day of each item's date, keeping
 * the order: «Hoy», «Ayer», then the weekday and date.
 */
export function groupByDay<T>(
  items: readonly T[],
  dateOf: (item: T) => string
): NoticeDay<T>[] {
  const days: NoticeDay<T>[] = []
  for (const item of items) {
    const date = dateOf(item)
    const key = new Date(date).toDateString()
    const last = days.at(-1)
    if (last !== undefined && last.key === key) {
      last.items.push(item)
      continue
    }
    days.push({
      key,
      heading: formatDayHeader(formatDayLabel(date)),
      items: [item],
    })
  }
  return days
}
