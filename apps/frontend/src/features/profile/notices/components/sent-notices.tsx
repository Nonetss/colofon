import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import {
  StatusDot,
  type StatusDotTone,
  StatusTag,
} from "@/components/shared/data-display/status/status-dot"
import { QueryState } from "@/components/shared/feedback/query-state"
import { Button } from "@/components/ui/button"
import { NoticeList } from "@/features/profile/notices/components/notice-list"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeMessageDialog } from "@/features/profile/notices/components/notice-message-dialog"
import { NoticeMeta } from "@/features/profile/notices/components/notice-meta"
import {
  NoticeFootnote,
  NoticeRow,
} from "@/features/profile/notices/components/notice-row"
import { NOTICE_STATE_TONES } from "@/features/profile/notices/components/notice-state-tag"
import { noticesEmpty } from "@/features/profile/notices/components/notices-empty"
import {
  useNoticeWithdraw,
  useSentNotices,
} from "@/features/profile/notices/hooks/use-notices"
import { placeLabel } from "@/features/profile/notices/model/notice-labels"
import {
  noticeQuote,
  noticeState,
} from "@/features/profile/notices/model/notice-state"
import {
  receivedSummary,
  recipientDetail,
  SENT_STATUS_LABELS,
  type SentStatus,
  sentStatus,
} from "@/features/profile/notices/model/sent-status"
import type {
  SentNotice,
  SentRecipient,
} from "@/features/profile/notices/model/types"
import { formatDateTime, formatTime } from "@/lib/format/date-time"

const STATUS_TONES = {
  active: "primary",
  withdrawn: "border",
  expired: "muted",
} satisfies Record<SentStatus, StatusDotTone>

/** When it stopped holding, on hover of the state; nothing while active. */
function statusHint(
  notice: SentNotice,
  status: SentStatus
): string | undefined {
  if (notice.withdrawnAt !== null) {
    return `Retirado el ${formatDateTime(notice.withdrawnAt)}`
  }
  if (status === "expired") {
    return `Caducó el ${formatDateTime(notice.expiresAt)}`
  }
  return undefined
}

/** Where it went, when, how many have it and, while active, its expiry. */
function footnote(notice: SentNotice, status: SentStatus): string[] {
  const parts = [
    placeLabel(notice),
    formatTime(notice.createdAt),
    receivedSummary(notice.recipients),
  ]
  if (status === "active") {
    parts.push(`Caduca el ${formatDateTime(notice.expiresAt)}`)
  }
  return parts
}

function Recipients({ notice, now }: { notice: SentNotice; now: Date }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1">
      {notice.recipients.map((recipient) => (
        <RecipientItem
          key={recipient.email}
          recipient={recipient}
          notice={notice}
          now={now}
        />
      ))}
    </ul>
  )
}

function RecipientItem({
  recipient,
  notice,
  now,
}: {
  recipient: SentRecipient
  notice: SentNotice
  now: Date
}) {
  const state = noticeState(
    {
      takenAt: recipient.takenAt,
      expiresAt: notice.expiresAt,
      withdrawnAt: notice.withdrawnAt,
    },
    now
  )
  return (
    <li className="flex min-w-0 items-center gap-1.5">
      <StatusDot tone={NOTICE_STATE_TONES[state]} className="shrink-0" />
      <Text variant="compact" className="truncate">
        {recipient.name}
      </Text>
      <Text variant="meta-sm" tone="muted" className="shrink-0">
        {recipientDetail(state, recipient.takenAt)}
      </Text>
    </li>
  )
}

function SentNoticeRow({
  notice,
  now,
  onWithdraw,
}: {
  notice: SentNotice
  now: Date
  onWithdraw: (notice: SentNotice) => void
}) {
  const status = sentStatus(notice, now)
  return (
    <NoticeRow
      status={
        <StatusTag
          dotTone={STATUS_TONES[status]}
          title={statusHint(notice, status)}
        >
          {SENT_STATUS_LABELS[status]}
        </StatusTag>
      }
      action={
        notice.withdrawnAt === null && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => onWithdraw(notice)}
          >
            Retirar
          </Button>
        )
      }
    >
      <NoticeMeta
        level={notice.level}
        startsAt={notice.startsAt}
        endsAt={notice.endsAt}
      />
      {notice.kind === "reply" && (
        <Text as="p" variant="meta-sm" tone="muted">
          Respuesta a {noticeQuote(notice.refersTo)}
        </Text>
      )}
      <NoticeMessage message={notice.message} muted={status !== "active"} />
      <Recipients notice={notice} now={now} />
      <NoticeFootnote parts={footnote(notice, status)} />
    </NoticeRow>
  )
}

/**
 * The notices the user sent, each with who has received it, and the
 * withdrawal of one that no longer holds.
 */
export function SentNotices() {
  const sent = useSentNotices()
  const withdraw = useNoticeWithdraw()
  const [withdrawing, setWithdrawing] = useState<SentNotice | null>(null)
  const now = new Date()

  return (
    <>
      <QueryState
        query={sent}
        loading="Cargando los avisos enviados..."
        error={{ title: "No se pudieron cargar los avisos enviados." }}
        isEmpty={(data) =>
          data.pages.every((page) => page.notices.length === 0)
        }
        empty={noticesEmpty("No has mandado avisos en los últimos 30 días.")}
      >
        {(data) => (
          <NoticeList
            notices={data.pages.flatMap((page) => page.notices)}
            renderNotice={(notice) => (
              <SentNoticeRow
                notice={notice}
                now={now}
                onWithdraw={setWithdrawing}
              />
            )}
            hasNextPage={sent.hasNextPage}
            isFetchingNextPage={sent.isFetchingNextPage}
            fetchNextPage={sent.fetchNextPage}
          />
        )}
      </QueryState>
      <NoticeMessageDialog
        open={withdrawing !== null}
        onOpenChange={(open) => {
          if (!open) setWithdrawing(null)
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
    </>
  )
}

/** The reason as the API takes it: left out when empty. */
function optionalMessage(message: string): string | undefined {
  if (message === "") return undefined
  return message
}
