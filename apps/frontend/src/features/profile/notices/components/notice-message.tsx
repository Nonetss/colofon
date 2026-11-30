import { Text } from "@/components/shared/brand/typography"

/** A notice's text as its sender wrote it, line breaks kept. */
export function NoticeMessage({ message }: { message: string }) {
  return (
    <Text as="p" variant="body" className="wrap-break-word whitespace-pre-wrap">
      {message}
    </Text>
  )
}
