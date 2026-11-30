import { Text } from "@/components/shared/brand/typography"

function messageTone(muted: boolean): "muted" | "default" {
  if (muted) return "muted"
  return "default"
}

/**
 * A notice's text as its sender wrote it, line breaks kept; muted once it
 * no longer holds.
 */
export function NoticeMessage({
  message,
  muted = false,
}: {
  message: string
  muted?: boolean
}) {
  return (
    <Text
      as="p"
      variant="body"
      tone={messageTone(muted)}
      className="wrap-break-word whitespace-pre-wrap"
    >
      {message}
    </Text>
  )
}
