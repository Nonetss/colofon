import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card"
import { NoticeList } from "@/features/profile/notices/components/notice-list"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeStateTag } from "@/features/profile/notices/components/notice-state-tag"
import { noticesEmpty } from "@/features/profile/notices/components/notices-empty"
import { useReceivedNotices } from "@/features/profile/notices/hooks/use-notices"
import { noticeState } from "@/features/profile/notices/model/notice-state"
import type { ReceivedNotice } from "@/features/profile/notices/model/types"
import { formatDateTime } from "@/lib/format/date-time"

function audienceLabel(notice: ReceivedNotice): string {
  if (notice.wholeOrganization) {
    return `${notice.organization.name} · Toda la organización`
  }
  return notice.organization.name
}

function ReceivedNoticeCard({
  notice,
  now,
}: {
  notice: ReceivedNotice
  now: Date
}) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
        <Text variant="title">De {notice.sender.name}</Text>
      </CardHeader>
      <CardContent className="px-4">
        <NoticeMessage message={notice.message} />
      </CardContent>
      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Text variant="meta-sm" tone="muted" className="mr-auto">
          {audienceLabel(notice)} · {formatDateTime(notice.createdAt)}
        </Text>
        <NoticeStateTag
          state={noticeState(notice.takenAt, notice.expiresAt, now)}
          takenAt={notice.takenAt}
        />
      </CardFooter>
    </Card>
  )
}

/**
 * The notices sent to the user, and whether each reached their agent.
 * Listing them doesn't mark them received.
 */
export function ReceivedNotices() {
  const received = useReceivedNotices()
  const now = new Date()

  return (
    <QueryState
      query={received}
      loading="Cargando los avisos recibidos..."
      error={{ title: "No se pudieron cargar los avisos recibidos." }}
      isEmpty={(data) => data.pages.every((page) => page.notices.length === 0)}
      empty={noticesEmpty("No te han mandado avisos en los últimos 30 días.")}
    >
      {(data) => (
        <NoticeList
          hasNextPage={received.hasNextPage}
          isFetchingNextPage={received.isFetchingNextPage}
          fetchNextPage={received.fetchNextPage}
        >
          {data.pages.map((page) =>
            page.notices.map((notice) => (
              <li key={notice.id} className="flex">
                <ReceivedNoticeCard notice={notice} now={now} />
              </li>
            ))
          )}
        </NoticeList>
      )}
    </QueryState>
  )
}
