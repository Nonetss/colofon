import { useEffect, useRef, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { Hint } from "@/components/shared/feedback/hint"
import { Button } from "@/components/ui/button"
import {
  OwnBubble,
  TheirBubble,
  WithdrawalLine,
} from "@/features/profile/notices/components/message-bubble"
import { ReplyComposer } from "@/features/profile/notices/components/reply-composer"
import {
  conversationTitle,
  openingQuote,
  replyTarget,
} from "@/features/profile/notices/model/conversation"
import { groupByDay } from "@/features/profile/notices/model/notice-days"
import { placeLabel } from "@/features/profile/notices/model/notice-labels"
import type {
  Conversation,
  ConversationMessage,
} from "@/features/profile/notices/model/types"
import { getIcon } from "@/lib/icons/registry"

const BackIcon = getIcon("navigation", "back")

/**
 * The open conversation: who it is with, its messages by day (the user's
 * on the right, the others' on the left, withdrawals across), and the box
 * to reply at the bottom. Mount it keyed by the conversation's id.
 */
export function ConversationView({
  conversation,
  now,
  onBack,
  onWithdraw,
}: {
  conversation: Conversation
  now: Date
  onBack: () => void
  onWithdraw: (message: ConversationMessage) => void
}) {
  const [pickedId, setPickedId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const { messages } = conversation
  const target = replyTarget(messages, pickedId)
  const firstId = messages[0]?.id
  const count = messages.length

  // Open at the latest message, and follow new ones as they arrive.
  useEffect(() => {
    const scroller = scrollRef.current
    if (scroller === null || count === 0) return
    scroller.scrollTop = scroller.scrollHeight
  }, [count])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex min-h-16 shrink-0 items-center gap-2 border-b px-4 py-2">
        <Hint label="Volver a las conversaciones">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Volver a las conversaciones"
            className="-ml-2 @3xl:hidden"
            onClick={onBack}
          >
            <BackIcon />
          </Button>
        </Hint>
        <div className="flex min-w-0 flex-col">
          <Text variant="title" className="truncate">
            {conversationTitle(messages)}
          </Text>
          <Text variant="meta-sm" tone="muted" className="truncate">
            {placeLabel(conversation)}
          </Text>
        </div>
      </header>
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4"
      >
        {groupByDay(messages, (message) => message.createdAt).map((day) => (
          <section key={day.key} className="flex flex-col gap-4">
            <Text variant="label" tone="muted" className="self-center">
              {day.heading}
            </Text>
            {day.items.map((message) => (
              <MessageItem
                key={message.id}
                message={message}
                quote={openingQuote(message, message.id === firstId)}
                now={now}
                isReplyTarget={message.id === target?.id}
                onReply={(picked) => setPickedId(picked.id)}
                onWithdraw={onWithdraw}
              />
            ))}
          </section>
        ))}
      </div>
      {target !== null && <ReplyComposer key={target.id} target={target} />}
      {target === null && (
        <Text
          as="p"
          variant="compact"
          tone="muted"
          className="border-t px-4 py-3"
        >
          Aquí verás las respuestas a tu aviso.
        </Text>
      )}
    </div>
  )
}

function MessageItem({
  message,
  quote,
  now,
  isReplyTarget,
  onReply,
  onWithdraw,
}: {
  message: ConversationMessage
  quote: string | null
  now: Date
  isReplyTarget: boolean
  onReply: (message: ConversationMessage) => void
  onWithdraw: (message: ConversationMessage) => void
}) {
  if (message.kind === "withdrawal") return <WithdrawalLine message={message} />
  if (message.mine) {
    return (
      <OwnBubble
        message={message}
        quote={quote}
        now={now}
        onWithdraw={onWithdraw}
      />
    )
  }
  return (
    <TheirBubble
      message={message}
      quote={quote}
      now={now}
      isReplyTarget={isReplyTarget}
      onReply={onReply}
    />
  )
}
