import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SectionHeading } from "@/components/shared/layout/section-heading"

// Pieces the resource forms share (secrets, SSH, APIs): a field's error
// line and its `aria-invalid`, and a ruled section under its micro-caps
// heading.

export function FieldError({ message }: { message: string | undefined }) {
  if (message === undefined) return null
  return (
    <Text as="p" variant="meta" tone="destructive" role="alert">
      {message}
    </Text>
  )
}

/** `aria-invalid` for a field with or without an error. */
export function invalid(message: string | undefined): true | undefined {
  if (message === undefined) return undefined
  return true
}

export function FormSection({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="space-y-3 border-t pt-5 first:border-t-0 first:pt-0">
      <SectionHeading as="h3" title={title} />
      {children}
    </section>
  )
}
