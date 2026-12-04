import { orpc } from "@/lib/orpc/client"

const PAGE_SIZE = 20

/**
 * The read of the user's conversations, shared by `/me/avisos` and the link
 * prefetch so both ask for the same cache entry.
 */
export function conversationsQuery() {
  return orpc.v1.notice.listConversations.infiniteOptions({
    input: (cursor: string | null) => ({ limit: PAGE_SIZE, cursor }),
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  })
}
