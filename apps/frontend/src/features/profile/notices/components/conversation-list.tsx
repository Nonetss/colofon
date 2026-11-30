import { Fragment } from "react"
import { Text } from "@/components/shared/brand/typography"
import {
  conversationPreview,
  conversationTitle,
  groupByRecency,
  listTime,
} from "@/features/profile/notices/model/conversation"
import type { Conversation } from "@/features/profile/notices/model/types"
import { useInfiniteScroll } from "@/hooks/scroll/use-infinite-scroll"
import { cn } from "@/lib/utils"

/**
 * The user's conversations, the most recently active first, under «Hoy»,
 * «Ayer», «Esta semana» and «Anteriores»: who each is with, its latest
 * message and when. Loads the next page as its end
 * scrolls into view.
 */
export function ConversationList({
  conversations,
  activeId,
  now,
  onOpen,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  conversations: readonly Conversation[]
  activeId: string | null
  now: Date
  onOpen: (id: string) => void
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
}) {
  const loadMore = () => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage()
  }
  const sentinelRef = useInfiniteScroll(null, loadMore, hasNextPage)

  return (
    <nav aria-label="Conversaciones" className="flex flex-col">
      <ul className="flex flex-col divide-y">
        {groupByRecency(
          conversations,
          (conversation) => conversation.lastActivityAt,
          now
        ).map((group) => (
          <Fragment key={group.heading}>
            <li className="sticky top-0 z-10 flex items-baseline justify-between gap-3 border-b bg-muted px-4 pt-3 pb-2">
              <Text variant="label">{group.heading}</Text>
              <Text variant="data" tone="muted">
                {group.items.length}
              </Text>
            </li>
            {group.items.map((conversation) => {
              const active = conversation.id === activeId
              return (
                <li key={conversation.id}>
                  <button
                    type="button"
                    aria-current={active}
                    onClick={() => onOpen(conversation.id)}
                    className={cn(
                      "flex w-full flex-col gap-0.5 px-4 py-3 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40",
                      active && "bg-primary/10 hover:bg-primary/10"
                    )}
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <Text variant="title" className="truncate">
                        {conversationTitle(conversation.messages)}
                      </Text>
                      <Text variant="data" tone="muted" className="shrink-0">
                        {listTime(conversation.lastActivityAt, now)}
                      </Text>
                    </span>
                    <Text
                      variant="compact"
                      tone="muted"
                      className="line-clamp-1"
                    >
                      {conversationPreview(conversation.messages)}
                    </Text>
                  </button>
                </li>
              )
            })}
          </Fragment>
        ))}
      </ul>
      <div ref={sentinelRef} />
      {isFetchingNextPage && (
        <Text as="p" variant="compact" tone="muted" className="px-4 py-3">
          Cargando más conversaciones...
        </Text>
      )}
    </nav>
  )
}
