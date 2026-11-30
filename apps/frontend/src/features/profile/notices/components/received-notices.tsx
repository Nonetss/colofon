import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { UserAvatar } from "@/components/shared/user/user-avatar"
import { Button } from "@/components/ui/button"
import { NoticeList } from "@/features/profile/notices/components/notice-list"
import { NoticeMessage } from "@/features/profile/notices/components/notice-message"
import { NoticeMessageDialog } from "@/features/profile/notices/components/notice-message-dialog"
import { NoticeMeta } from "@/features/profile/notices/components/notice-meta"
import {
  NoticeFootnote,
  NoticeRow,
} from "@/features/profile/notices/components/notice-row"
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
import { formatTime } from "@/lib/format/date-time"
import { getIcon } from "@/lib/icons/registry"

const ReplyIcon = getIcon("communication", "reply")

/** What the notice is beside its sender's name; nothing for a plain one. */
function context(notice: ReceivedNotice): string | null {
  if (notice.kind === "withdrawal") {
    return `retiró el aviso ${noticeQuote(notice.refersTo)}`
  }
  if (notice.kind === "reply") {
    return `respondió a tu aviso ${noticeQuote(notice.refersTo)}`
  }
  return null
}

function ReceivedNoticeRow({
  notice,
  now,
  onReply,
}: {
  notice: ReceivedNotice
  now: Date
  onReply: (notice: ReceivedNotice) => void
}) {
  const about = context(notice)
  return (
    <NoticeRow
      leading={
        <UserAvatar
          displayName={notice.sender.name}
          size="xs"
          className="shrink-0"
        />
      }
      status={
        <NoticeStateTag
          state={noticeState(notice, now)}
          takenAt={notice.takenAt}
        />
      }
      action={
        notice.kind !== "withdrawal" && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => onReply(notice)}
          >
            <ReplyIcon />
            Responder
          </Button>
        )
      }
    >
      <div className="flex min-h-6 flex-wrap items-baseline gap-x-2">
        <Text variant="title">{notice.sender.name}</Text>
        {about !== null && (
          <Text variant="meta-sm" tone="muted" className="wrap-break-word">
            {about}
          </Text>
        )}
      </div>
      <NoticeMeta
        level={notice.level}
        startsAt={notice.startsAt}
        endsAt={notice.endsAt}
      />
      {notice.message !== "" && (
        <NoticeMessage
          message={notice.message}
          muted={notice.kind === "withdrawal"}
        />
      )}
      <NoticeFootnote
        parts={[placeLabel(notice), formatTime(notice.createdAt)]}
      />
    </NoticeRow>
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
            notices={data.pages.flatMap((page) => page.notices)}
            renderNotice={(notice) => (
              <ReceivedNoticeRow
                notice={notice}
                now={now}
                onReply={setReplying}
              />
            )}
            hasNextPage={received.hasNextPage}
            isFetchingNextPage={received.isFetchingNextPage}
            fetchNextPage={received.fetchNextPage}
          />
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
