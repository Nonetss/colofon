import { StatusTag } from "@/components/shared/data-display/status/status-dot"
import {
  NOTICE_STATE_LABELS,
  type NoticeState,
} from "@/features/profile/notices/model/notice-state"
import { formatDateTime } from "@/lib/format/date-time"

const STATE_TONES = {
  received: "primary",
  pending: "muted",
  withdrawn: "muted",
  missed: "destructive",
} satisfies Record<NoticeState, "primary" | "muted" | "destructive">

function stateLabel(state: NoticeState, takenAt: string | null): string {
  if (state === "received" && takenAt !== null) {
    return `${NOTICE_STATE_LABELS.received} · ${formatDateTime(takenAt)}`
  }
  return NOTICE_STATE_LABELS[state]
}

/** Whether a notice reached one recipient's agent, and when. */
export function NoticeStateTag({
  state,
  takenAt,
}: {
  state: NoticeState
  takenAt: string | null
}) {
  return (
    <StatusTag dotTone={STATE_TONES[state]}>
      {stateLabel(state, takenAt)}
    </StatusTag>
  )
}
