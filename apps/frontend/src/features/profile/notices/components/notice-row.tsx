import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"

/**
 * One notice in the list: an optional leading avatar, the notice itself,
 * and its state and action, beside it from `@xl` and below it before.
 */
export function NoticeRow({
  leading,
  children,
  status,
  action,
}: {
  leading?: ReactNode
  children: ReactNode
  status: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="grid gap-3 px-4 py-4 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:gap-6">
      <div className="flex min-w-0 gap-3">
        {leading}
        <div className="flex min-w-0 flex-1 flex-col gap-2">{children}</div>
      </div>
      <div className="flex items-center justify-between gap-3 @xl:flex-col @xl:items-end @xl:justify-start">
        {status}
        {action}
      </div>
    </div>
  )
}

/** The row's small print: where it went and when, joined by «·». */
export function NoticeFootnote({ parts }: { parts: readonly string[] }) {
  return (
    <Text as="p" variant="meta-sm" tone="muted">
      {parts.join(" · ")}
    </Text>
  )
}
