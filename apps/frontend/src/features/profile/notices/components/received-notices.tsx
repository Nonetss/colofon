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
  useNoticeReply,
  useReceivedNotices,
} from "@/features/profile/notices/hooks/use-notices"
import { placeLabel } from "@/features/profile/notices/model/notice-labels"
import {
  noticeQuote,
  noticeState,
} from "@/features/profile/notices/model/notice-state"
import type { ReceivedNotice } from "@/features/profile/notices/model/types"
import { formatDateTime } from "@/lib/format/date-time"

/** Who sent it, and what kind of notice it is. */
function headline(notice: ReceivedNotice): string {
  if (notice.kind === "withdrawal") {
    return `${notice.sender.name} retiró el aviso ${noticeQuote(notice.refersTo)}`
  }
  if (notice.kind === "reply") return `Respuesta de ${notice.sender.name}`
  return `De ${notice.sender.name}`
}

function ReceivedNoticeCard({
  notice,
  now,
  onReply,
}: {
  notice: ReceivedNotice
  now: Date
  onReply: (notice: ReceivedNotice) => void
}) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="flex flex-col gap-1 px-4">
        <Text variant="title">{headline(notice)}</Text>
        <NoticeMeta
          level={notice.level}
          startsAt={notice.startsAt}
          endsAt={notice.endsAt}
        />
        {notice.kind === "reply" && (
          <Text variant="meta-sm" tone="muted">
            A tu aviso {noticeQuote(notice.refersTo)}
          </Text>
        )}
      </CardHeader>
      {notice.message !== "" && (
        <CardContent className="px-4">
          <NoticeMessage message={notice.message} />
        </CardContent>
      )}
      <CardFooter className="flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Text variant="meta-sm" tone="muted" className="mr-auto">
          {placeLabel(notice)} · {formatDateTime(notice.createdAt)}
        </Text>
        <NoticeStateTag
          state={noticeState(notice, now)}
          takenAt={notice.takenAt}
        />
        {notice.kind !== "withdrawal" && (
          <Button variant="outline" size="sm" onClick={() => onReply(notice)}>
            Responder
          </Button>
        )}
      </CardFooter>
    </Card>
  )
}

/**
 * The notices sent to the user, whether each reached their agent, and the
 * reply to one. Listing them doesn't mark them received.
 */
export function ReceivedNotices() {
  const received = useReceivedNotices()
  const reply = useNoticeReply()
  const [replying, setReplying] = useState<ReceivedNotice | null>(null)
  const now = new Date()

  return (
    <>
      <QueryState
        query={received}
        loading="Cargando los avisos recibidos..."
        error={{ title: "No se pudieron cargar los avisos recibidos." }}
        isEmpty={(data) =>
          data.pages.every((page) => page.notices.length === 0)
        }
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
                  <ReceivedNoticeCard
                    notice={notice}
                    now={now}
                    onReply={setReplying}
                  />
                </li>
              ))
            )}
          </NoticeList>
        )}
      </QueryState>
      <NoticeMessageDialog
        open={replying !== null}
        onOpenChange={(open) => {
          if (!open) setReplying(null)
        }}
        title={replyTitle(replying)}
        description="La respuesta le llega solo a quien te mandó el aviso, enlazada a él, una sola vez."
        label="Respuesta"
        placeholder="Ok, espero a que termines"
        required
        submitLabel="Responder"
        isPending={reply.isPending}
        onSubmit={async (message) => {
          if (replying === null) return
          await reply.mutateAsync({ id: replying.id, message })
        }}
      />
    </>
  )
}

function replyTitle(notice: ReceivedNotice | null): string {
  if (notice === null) return "Responder"
  return `Responder a ${notice.sender.name}`
}
