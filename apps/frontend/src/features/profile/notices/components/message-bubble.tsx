import { boxVariants } from "@/components/shared/brand/box"
import { Text } from "@/components/shared/brand/typography"
import {
  StatusDot,
  type StatusDotTone,
  StatusTag,
} from "@/components/shared/data-display/status/status-dot"
import { Button } from "@/components/ui/button"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeMeta } from "@/features/profile/notices/components/notice-meta"
import {
  NOTICE_STATE_TONES,
  NoticeStateTag,
} from "@/features/profile/notices/components/notice-state-tag"
import { noticeState } from "@/features/profile/notices/model/notice-state"
import {
  recipientDetail,
  SENT_STATUS_LABELS,
  type SentStatus,
  sentStatus,
} from "@/features/profile/notices/model/sent-status"
import type { ConversationMessage } from "@/features/profile/notices/model/types"
import { formatDateTime, formatTime } from "@/lib/format/date-time"
import { cn } from "@/lib/utils"

const STATUS_TONES = {
  active: "primary",
  withdrawn: "border",
  expired: "muted",
} satisfies Record<SentStatus, StatusDotTone>

/** When it stopped holding, on hover of the state; nothing while active. */
function statusHint(
  message: ConversationMessage,
  status: SentStatus
): string | undefined {
  if (message.withdrawnAt !== null) {
    return `Retirado el ${formatDateTime(message.withdrawnAt)}`
  }
  if (status === "expired") {
    return `Caducó el ${formatDateTime(message.expiresAt)}`
  }
  return `Caduca el ${formatDateTime(message.expiresAt)}`
}

/** The bubble's text: what it answers when that isn't above, level, window. */
function BubbleBody({
  message,
  quote,
  muted,
}: {
  message: ConversationMessage
  quote: string | null
  muted: boolean
}) {
  return (
    <>
      {quote !== null && (
        <Text as="p" variant="meta-sm" tone="muted" className="wrap-break-word">
          {quote}
        </Text>
      )}
      <NoticeMeta
        level={message.level}
        startsAt={message.startsAt}
        endsAt={message.endsAt}
      />
      <NoticeMessage message={message.message} muted={muted} />
    </>
  )
}

/**
 * A message the user sent, on the right: its text, then its time, whether
 * it still holds, «Retirar», and who has received it.
 */
export function OwnBubble({
  message,
  quote,
  now,
  onWithdraw,
}: {
  message: ConversationMessage
  quote: string | null
  now: Date
  onWithdraw: (message: ConversationMessage) => void
}) {
  const status = sentStatus(message, now)
  return (
    <div className="flex flex-col items-end gap-1.5 pl-8 @xl:pl-24">
      <div className="flex max-w-full flex-col gap-1.5 rounded-xl bg-muted px-3 py-2">
        <BubbleBody
          message={message}
          quote={quote}
          muted={status !== "active"}
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
        <Text variant="data" tone="muted">
          {formatTime(message.createdAt)}
        </Text>
        <StatusTag
          dotTone={STATUS_TONES[status]}
          title={statusHint(message, status)}
        >
          {SENT_STATUS_LABELS[status]}
        </StatusTag>
        {message.withdrawnAt === null && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => onWithdraw(message)}
          >
            Retirar
          </Button>
        )}
      </div>
      <ul className="flex flex-wrap justify-end gap-x-4 gap-y-1">
        {message.recipients.map((recipient) => {
          const state = noticeState(
            {
              takenAt: recipient.takenAt,
              expiresAt: message.expiresAt,
              withdrawnAt: message.withdrawnAt,
            },
            now
          )
          return (
            <li
              key={recipient.email}
              className="flex min-w-0 items-center gap-1.5"
            >
              <StatusDot
                tone={NOTICE_STATE_TONES[state]}
                className="shrink-0"
              />
              <Text variant="meta-sm" className="truncate">
                {recipient.name}
              </Text>
              <Text variant="meta-sm" tone="muted" className="shrink-0">
                {recipientDetail(state, recipient.takenAt)}
              </Text>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/**
 * A message addressed to the user, on the left: its sender, its text, then
 * its time, whether it reached their agent and «Responder».
 */
export function TheirBubble({
  message,
  quote,
  now,
  isReplyTarget,
  onReply,
}: {
  message: ConversationMessage
  quote: string | null
  now: Date
  isReplyTarget: boolean
  onReply: (message: ConversationMessage) => void
}) {
  return (
    <div className="flex flex-col items-start gap-1.5 pr-8 @xl:pr-24">
      <Text variant="meta-sm" tone="muted">
        {message.sender.name}
      </Text>
      <div
        className={cn(
          boxVariants(),
          "flex max-w-full flex-col gap-1.5 px-3 py-2",
          isReplyTarget && "border-foreground/25"
        )}
      >
        <BubbleBody message={message} quote={quote} muted={false} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Text variant="data" tone="muted">
          {formatTime(message.createdAt)}
        </Text>
        <NoticeStateTag
          state={noticeState(message, now)}
          takenAt={message.takenAt}
        />
        {isReplyTarget && (
          <Text variant="meta-sm" tone="muted">
            Respondiendo a este
          </Text>
        )}
        {!isReplyTarget && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => onReply(message)}
          >
            Responder
          </Button>
        )}
      </div>
    </div>
  )
}

/** A withdrawal, as a line across the conversation, with its reason. */
export function WithdrawalLine({ message }: { message: ConversationMessage }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 text-center">
      <Text variant="status" tone="muted">
        {withdrawalHeadline(message)} · {formatTime(message.createdAt)}
      </Text>
      {message.message !== "" && (
        <Text
          as="p"
          variant="meta-sm"
          tone="muted"
          className="wrap-break-word whitespace-pre-wrap"
        >
          «{message.message}»
        </Text>
      )}
    </div>
  )
}

function withdrawalHeadline(message: ConversationMessage): string {
  if (message.mine) return "Retiraste el aviso"
  return `${message.sender.name} retiró el aviso`
}
