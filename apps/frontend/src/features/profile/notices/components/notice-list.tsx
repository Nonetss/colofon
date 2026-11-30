import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"
import { useInfiniteScroll } from "@/hooks/scroll/use-infinite-scroll"

/** A page of notice cards that loads the next page as it scrolls into view. */
export function NoticeList({
  children,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  children: ReactNode
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
}) {
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }
  const sentinelRef = useInfiniteScroll(null, loadMore, hasNextPage)

  return (
    <div className="@container flex flex-col gap-3">
      <ul className="grid gap-3 @3xl:grid-cols-2">{children}</ul>
      <div ref={sentinelRef} />
      {isFetchingNextPage && (
        <Text as="p" variant="compact" tone="muted">
          Cargando más avisos...
        </Text>
      )}
    </div>
  )
}
