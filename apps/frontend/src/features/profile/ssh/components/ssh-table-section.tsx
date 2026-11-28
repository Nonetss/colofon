import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SectionHeading } from "@/components/shared/layout/section-heading"

/** A table of the page under its heading, count and one line of context. */
export function SshTableSection({
  title,
  count,
  description,
  children,
}: {
  title: string
  count: number
  description: string
  children: ReactNode
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <SectionHeading as="h2" title={title} count={count} />
        <Text as="p" variant="compact" tone="muted">
          {description}
        </Text>
      </div>
      {children}
    </section>
  )
}
