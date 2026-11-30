import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"
import { formatTime } from "@/lib/format/date-time"

/**
 * One notice in the list, read like a message: who it went to or came from,
 * its time and state on top; then what was written, set apart as a quote;
 * then how it was delivered and what can be done with it.
 */
export function NoticeRow({
  heading,
  createdAt,
  status,
  children,
  footer,
  action,
}: {
  heading: ReactNode
  createdAt: string
  status: ReactNode
  children: ReactNode
  footer?: ReactNode
  action?: ReactNode
}) {
  return (
    <article className="flex flex-col gap-3 px-4 py-4">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">{heading}</div>
        <div className="flex shrink-0 items-center gap-3">
          <Text variant="data" tone="muted">
            {formatTime(createdAt)}
          </Text>
          {status}
        </div>
      </header>
      <div className="flex flex-col gap-2 border-l-2 pl-3">{children}</div>
      {(footer !== undefined || action !== undefined) && (
        <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            {footer}
          </div>
          {action}
        </footer>
      )}
    </article>
  )
}

/** A heading line: a micro-caps word, then who. */
export function NoticeHeading({
  label,
  who,
  detail,
}: {
  label: string
  who: string
  detail?: string | null
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <div className="flex min-w-0 items-baseline gap-2">
        <Text variant="label" tone="muted" className="shrink-0">
          {label}
        </Text>
        <Text variant="title" className="wrap-break-word">
          {who}
        </Text>
      </div>
      {detail !== undefined && detail !== null && (
        <Text variant="meta-sm" tone="muted" className="wrap-break-word">
          {detail}
        </Text>
      )}
    </div>
  )
}
