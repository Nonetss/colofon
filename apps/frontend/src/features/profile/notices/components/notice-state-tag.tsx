import {
  type StatusDotTone,
  StatusTag,
} from "@/components/shared/data-display/status/status-dot"
import {
  NOTICE_STATE_LABELS,
  type NoticeState,
} from "@/features/profile/notices/model/notice-state"
import { formatDateTime } from "@/lib/format/date-time"

/**
 * A recipient's state as a dot: ink once received (ok), the accent while it
 * can still arrive, a hairline once withdrawn, destructive when it expired
 * unread.
 */
export const NOTICE_STATE_TONES = {
  received: "foreground",
  pending: "primary",
  withdrawn: "border",
  missed: "destructive",
} satisfies Record<NoticeState, StatusDotTone>

function receivedHint(
  state: NoticeState,
  takenAt: string | null
): string | undefined {
  if (state !== "received" || takenAt === null) return undefined
  return `Lo recibió tu IA el ${formatDateTime(takenAt)}`
}

/** Whether a notice reached the user's agent; when, on hover. */
export function NoticeStateTag({
  state,
  takenAt,
}: {
  state: NoticeState
  takenAt: string | null
}) {
  return (
    <StatusTag
      dotTone={NOTICE_STATE_TONES[state]}
      title={receivedHint(state, takenAt)}
    >
      {NOTICE_STATE_LABELS[state]}
    </StatusTag>
  )
}
