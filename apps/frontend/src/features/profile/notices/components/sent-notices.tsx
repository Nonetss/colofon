import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { NoticeList } from "@/features/profile/notices/components/notice-list"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeMessageDialog } from "@/features/profile/notices/components/notice-message-dialog"
import { NoticeMeta } from "@/features/profile/notices/components/notice-meta"
import { NoticeStateTag } from "@/features/profile/notices/components/notice-state-tag"
import { noticesEmpty } from "@/features/profile/notices/components/notices-empty"
import {
  useNoticeWithdraw,
  useSentNotices,
} from "@/features/profile/notices/hooks/use-notices"
import { placeLabel } from "@/features/profile/notices/model/notice-labels"
import {
  isExpired,
  noticeQuote,
  noticeState,
} from "@/features/profile/notices/model/notice-state"
import type { SentNotice } from "@/features/profile/notices/model/types"
import { formatDateTime } from "@/lib/format/date-time"

function expiryLabel(notice: SentNotice, now: Date): string {
  if (notice.withdrawnAt !== null) {
    return `Retirado el ${formatDateTime(notice.withdrawnAt)}`
  }
  if (isExpired(notice.expiresAt, now)) return "Caducado"
  return `Caduca el ${formatDateTime(notice.expiresAt)}`
}

function SentNoticeCard({
  notice,
  now,
  onWithdraw,
}: {
  notice: SentNotice
  now: Date
  onWithdraw: (notice: SentNotice) => void
}) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="flex flex-col gap-1 px-4">
        <NoticeMeta
          level={notice.level}
          startsAt={notice.startsAt}
          endsAt={notice.endsAt}
        />
        {notice.kind === "reply" && (
          <Text variant="meta-sm" tone="muted">
            Respuesta a {noticeQuote(notice.refersTo)}
          </Text>
        )}
        <NoticeMessage message={notice.message} />
      </CardHeader>
      <CardContent className="flex flex-col gap-2 px-4">
        <Text variant="label" tone="muted">
          Destinatarios
        </Text>
        <ul className="flex flex-col gap-1.5">
          {notice.recipients.map((recipient) => (
            <li
              key={recipient.email}
              className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5"
            >
              <Text variant="compact" className="truncate">
                {recipient.name}
              </Text>
              <NoticeStateTag
                state={noticeState(
                  {
                    takenAt: recipient.takenAt,
                    expiresAt: notice.expiresAt,
                    withdrawnAt: notice.withdrawnAt,
                  },
                  now
                )}
                takenAt={recipient.takenAt}
              />
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Text variant="meta-sm" tone="muted" className="mr-auto">
          {placeLabel(notice)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {formatDateTime(notice.createdAt)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {expiryLabel(notice, now)}
        </Text>
        {notice.withdrawnAt === null && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onWithdraw(notice)}
          >
            Retirar
          </Button>
        )}
      </CardFooter>
    </Card>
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
            hasNextPage={sent.hasNextPage}
            isFetchingNextPage={sent.isFetchingNextPage}
            fetchNextPage={sent.fetchNextPage}
          >
            {data.pages.map((page) =>
              page.notices.map((notice) => (
                <li key={notice.id} className="flex">
                  <SentNoticeCard
                    notice={notice}
                    now={now}
                    onWithdraw={setWithdrawing}
                  />
                </li>
              ))
            )}
          </NoticeList>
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
