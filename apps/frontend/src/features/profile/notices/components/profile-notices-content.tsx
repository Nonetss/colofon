import { QueryState } from "@/components/shared/feedback/query-state"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { NoticesChat } from "@/features/profile/notices/components/notices-chat"
import { noticesEmpty } from "@/features/profile/notices/components/notices-empty"
import { useConversations } from "@/features/profile/notices/hooks/use-notices"
import type { Conversation } from "@/features/profile/notices/model/types"

/** Every loaded page's conversations; none before the first loads. */
function loadedConversations(
  data: { pages: { conversations: Conversation[] }[] } | undefined
): Conversation[] {
  if (data === undefined) return []
  return data.pages.flatMap((page) => page.conversations)
}

/**
 * The notices of the last 30 days as conversations: each notice with the
 * replies and withdrawals that refer back to it, as far as the user sent or
 * received them. With conversations, the chat fills the whole page column;
 * while loading, on error or with none, the page keeps its hero. Reading
 * them here never marks one as received, so it still reaches the agent.
 */
export function ProfileNoticesContent() {
  const query = useConversations()
  const conversations = loadedConversations(query.data)
  const chat = (
    <NoticesChat
      conversations={conversations}
      hasNextPage={query.hasNextPage}
      isFetchingNextPage={query.isFetchingNextPage}
      fetchNextPage={query.fetchNextPage}
    />
  )

  if (conversations.length > 0) {
    return (
      <PageShell maxWidth="full" padding="none">
        {chat}
      </PageShell>
    )
  }

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero surface="profile-notices" />
        <QueryState
          query={query}
          loading="Cargando las conversaciones..."
          error={{ title: "No se pudieron cargar los avisos." }}
          isEmpty={(data) => loadedConversations(data).length === 0}
          empty={noticesEmpty("No hay avisos en los últimos 30 días.")}
        >
          {() => chat}
        </QueryState>
      </div>
    </PageShell>
  )
}
