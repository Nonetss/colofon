import { Text } from "@/components/shared/brand/typography"
import { StatusTag } from "@/components/shared/data-display/status/status-dot"
import {
  LEVEL_LABELS,
  windowLabel,
} from "@/features/profile/notices/model/notice-labels"

const LEVEL_TONES = {
  warning: "foreground",
  urgent: "destructive",
} satisfies Record<"warning" | "urgent", "foreground" | "destructive">

/**
 * A notice's level (when it isn't plain information) and window, above its
 * message; nothing for an info notice without a window.
 */
export function NoticeMeta({
  level,
  startsAt,
  endsAt,
}: {
  level: "info" | "warning" | "urgent"
  startsAt: string | null
  endsAt: string | null
}) {
  const window = windowLabel({ startsAt, endsAt })
  if (level === "info" && window === null) return null
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {level !== "info" && (
        <StatusTag dotTone={LEVEL_TONES[level]}>
          {LEVEL_LABELS[level]}
        </StatusTag>
      )}
      {window !== null && (
        <Text variant="meta-sm" tone="muted">
          {window}
        </Text>
      )}
    </div>
  )
}
