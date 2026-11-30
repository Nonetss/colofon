import { Fragment, type ReactNode } from "react"
import { boxVariants } from "@/components/shared/brand/box"
import { Text } from "@/components/shared/brand/typography"
import { groupByDay } from "@/features/profile/notices/model/notice-days"
import { useInfiniteScroll } from "@/hooks/scroll/use-infinite-scroll"
import { cn } from "@/lib/utils"

/**
 * The notices in one ruled box, under a heading per day, loading the next
 * page as the end scrolls into view.
 */
export function NoticeList<T extends { id: string; createdAt: string }>({
  notices,
  renderNotice,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  notices: readonly T[]
  renderNotice: (notice: T) => ReactNode
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
}) {
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }
  const sentinelRef = useInfiniteScroll(null, loadMore, hasNextPage)
  const days = groupByDay(notices, (notice) => notice.createdAt)

  return (
    <div className="flex flex-col gap-3">
      <ul className={cn(boxVariants(), "divide-y overflow-hidden")}>
        {days.map((day) => (
          <Fragment key={day.key}>
            <li className="bg-muted/30 px-4 py-2">
              <Text variant="label" tone="muted">
                {day.heading}
              </Text>
            </li>
            {day.items.map((notice) => (
              <li key={notice.id} className="@container">
                {renderNotice(notice)}
              </li>
            ))}
          </Fragment>
        ))}
      </ul>
      <div ref={sentinelRef} />
      {isFetchingNextPage && (
        <Text as="p" variant="compact" tone="muted">
          Cargando más avisos...
        </Text>
      )}
    </div>
  )
}
