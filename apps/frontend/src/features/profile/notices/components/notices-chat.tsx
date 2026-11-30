import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { ConversationList } from "@/features/profile/notices/components/conversation-list"
import { ConversationView } from "@/features/profile/notices/components/conversation-view"
import { NoticeMessageDialog } from "@/features/profile/notices/components/notice-message-dialog"
import { useNoticeWithdraw } from "@/features/profile/notices/hooks/use-notices"
import type {
  Conversation,
  ConversationMessage,
} from "@/features/profile/notices/model/types"
import { resolveIconRef } from "@/lib/icons/registry"
import { getAppSurface } from "@/lib/navigation/app-surfaces"
import { cn } from "@/lib/utils"

const surface = getAppSurface("profile-notices")
const SurfaceIcon = resolveIconRef(surface.icon)

/** The conversation the user opened, else the most recently active. */
function openConversation(
  conversations: readonly Conversation[],
  openId: string | null
): Conversation | undefined {
  const picked = conversations.find((each) => each.id === openId)
  if (picked !== undefined) return picked
  return conversations[0]
}

/**
 * The notices as a chat filling the page column below the navbar: the
 * conversations, headed by the page's title, beside the open one from the
 * container's `@3xl`; below it, the list and the open conversation take
 * turns, with a way back to the list.
 */
export function NoticesChat({
  conversations,
  hasNextPage,
  isFetchingNextPage,
  fetchNextPage,
}: {
  conversations: readonly Conversation[]
  hasNextPage: boolean
  isFetchingNextPage: boolean
  fetchNextPage: () => unknown
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const [withdrawing, setWithdrawing] = useState<ConversationMessage | null>(
    null
  )
  const withdraw = useNoticeWithdraw()
  const open = openConversation(conversations, openId)
  const showingConversation = openId !== null
  const now = new Date()

  return (
    <div className="@container">
      <div className="grid h-[calc(100dvh-var(--navbar-height))] min-h-96 overflow-hidden @3xl:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)] @7xl:grid-cols-[28rem_minmax(0,1fr)]">
        <div
          className={cn(
            "flex min-h-0 flex-col @3xl:border-r",
            showingConversation && "@max-3xl:hidden"
          )}
        >
          <header className="flex min-h-16 shrink-0 items-center gap-2.5 border-b px-4">
            <SurfaceIcon className="size-5 shrink-0 text-primary" />
            <Text as="h1" variant="display">
              {surface.label}
            </Text>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ConversationList
              conversations={conversations}
              activeId={open?.id ?? null}
              now={now}
              onOpen={setOpenId}
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              fetchNextPage={fetchNextPage}
            />
          </div>
        </div>
        <div
          className={cn("min-h-0", !showingConversation && "@max-3xl:hidden")}
        >
          {open !== undefined && (
            <ConversationView
              key={open.id}
              conversation={open}
              now={now}
              onBack={() => setOpenId(null)}
              onWithdraw={setWithdrawing}
            />
          )}
        </div>
      </div>
      <NoticeMessageDialog
        open={withdrawing !== null}
        onOpenChange={(next) => {
          if (!next) setWithdrawing(null)
        }}
        title="Retirar el aviso"
        description="Quien aún no lo ha recibido ya no lo recibirá. A quien ya lo recibió le llegará la retirada, con el motivo o la corrección si la escribes."
        label="Motivo o corrección (opcional)"
        placeholder="Era mañana, no hoy"
        required={false}
        submitLabel="Retirar"
        submitVariant="destructive"
        isPending={withdraw.isPending}
        onSubmit={async (message) => {
          if (withdrawing === null) return
          await withdraw.mutateAsync({
            id: withdrawing.id,
            message: optionalMessage(message),
          })
        }}
      />
    </div>
  )
}

/** The reason as the API takes it: left out when empty. */
function optionalMessage(message: string): string | undefined {
  if (message === "") return undefined
  return message
}
