import { useInfiniteQuery } from "@tanstack/react-query"
import { orpc } from "@/lib/orpc/client"

const PAGE_SIZE = 20

/** The user's sent notices of the last 30 days, newest first. */
export function useSentNotices() {
  return useInfiniteQuery(
    orpc.v1.notice.listSent.infiniteOptions({
      input: (cursor: string | null) => ({ limit: PAGE_SIZE, cursor }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    })
  )
}

/** The notices sent to the user in the last 30 days, newest first. */
export function useReceivedNotices() {
  return useInfiniteQuery(
    orpc.v1.notice.listReceived.infiniteOptions({
      input: (cursor: string | null) => ({ limit: PAGE_SIZE, cursor }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    })
  )
}
