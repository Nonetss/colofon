import { createHighlighter } from "@tanstack/highlight/core"
import { json } from "@tanstack/highlight/languages/json"
import type * as React from "react"
import { textVariants } from "@/components/shared/brand/typography"
import { HighlightedTokens } from "@/components/shared/data-display/code/highlighted-tokens"
import { cn } from "@/lib/utils"

/** JSON only, the same tokenizer `JsonView` uses. */
const jsonHighlighter = createHighlighter({ languages: [json] })

/** What both layers share, so the caret sits on the coloured text. */
const layerClass = cn(
  textVariants({ role: "data" }),
  "col-start-1 row-start-1 m-0 min-h-full w-full px-3 py-2 leading-relaxed whitespace-pre-wrap break-all"
)

/**
 * The text the coloured layer shows: a trailing newline gets a space after
 * it, or the layer would be a line shorter than the textarea.
 */
export function highlightSource(value: string): string {
  if (value.endsWith("\n")) return `${value} `
  return value
}

type JsonEditorProps = Omit<
  React.ComponentProps<"textarea">,
  "value" | "onChange" | "children"
> & {
  value: string
  onChange: (value: string) => void
}

/**
 * A JSON field with syntax highlighting: a plain textarea whose text is
 * transparent, over a `<pre>` coloured with the `--th-*` palette of
 * `styles/app/syntax.css`. Both grow with the content in the same grid cell,
 * so typing, selecting, undo and the browser's own behaviour stay a
 * textarea's.
 */
export function JsonEditor({
  value,
  onChange,
  className,
  ...props
}: JsonEditorProps) {
  const tokens = jsonHighlighter.tokenize(highlightSource(value), {
    lang: "json",
  }).tokens

  return (
    <div
      data-slot="json-editor"
      className={cn(
        "grid min-h-16 w-full rounded-md border border-input bg-muted/30 shadow-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive has-aria-invalid:ring-destructive/20 dark:bg-input/30",
        className
      )}
    >
      <pre aria-hidden className={cn(layerClass, "text-foreground/90")}>
        <HighlightedTokens tokens={tokens} />
      </pre>
      <textarea
        {...props}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        className={cn(
          layerClass,
          "resize-none overflow-hidden bg-transparent text-transparent caret-foreground outline-none selection:bg-primary/25 selection:text-transparent placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
        )}
      />
    </div>
  )
}
