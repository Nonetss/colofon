import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { NoticeList } from "@/features/profile/notices/components/notice-list"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeStateTag } from "@/features/profile/notices/components/notice-state-tag"
import { noticesEmpty } from "@/features/profile/notices/components/notices-empty"
import { useSentNotices } from "@/features/profile/notices/hooks/use-notices"
import {
  isExpired,
  noticeState,
} from "@/features/profile/notices/model/notice-state"
import type { SentNotice } from "@/features/profile/notices/model/types"
import { formatDateTime } from "@/lib/format/date-time"

function audienceLabel(notice: SentNotice): string {
  if (notice.wholeOrganization) {
    return `${notice.organization.name} · Toda la organización`
  }
  return notice.organization.name
}

function expiryLabel(notice: SentNotice, now: Date): string {
  if (isExpired(notice.expiresAt, now)) return "Caducado"
  return `Caduca el ${formatDateTime(notice.expiresAt)}`
}

function SentNoticeCard({ notice, now }: { notice: SentNotice; now: Date }) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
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
                state={noticeState(recipient.takenAt, notice.expiresAt, now)}
                takenAt={recipient.takenAt}
              />
            </li>
          ))}
        </ul>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Text variant="meta-sm" tone="muted" className="mr-auto">
          {audienceLabel(notice)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {formatDateTime(notice.createdAt)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {expiryLabel(notice, now)}
        </Text>
      </CardFooter>
    </Card>
  )
}

/** The notices the user sent, each with who has received it. */
export function SentNotices() {
  const sent = useSentNotices()
  const now = new Date()

  return (
    <QueryState
      query={sent}
      loading="Cargando los avisos enviados..."
      error={{ title: "No se pudieron cargar los avisos enviados." }}
      isEmpty={(data) => data.pages.every((page) => page.notices.length === 0)}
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
                <SentNoticeCard notice={notice} now={now} />
              </li>
            ))
          )}
        </NoticeList>
      )}
    </QueryState>
  )
}
