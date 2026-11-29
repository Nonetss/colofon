import { Hint } from "@/components/shared/feedback/hint"
import { Button } from "@/components/ui/button"
import { useCopyToClipboard } from "@/hooks/browser/use-copy-to-clipboard"
import { notifySuccess } from "@/lib/browser/toast"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const CheckIcon = getIcon("controls", "check")
const CopyIcon = getIcon("actions", "copy")

export type CopyButtonSize = "icon-xs" | "icon" | "icon-sm"

interface CopyButtonProps {
  /** Text to write to the clipboard. */
  text: string
  /** ARIA label when idle. The "copied" label is `idleLabel` prefixed with the verb. */
  label: string
  /** Label announced when in the `copied` state. Defaults to `{label} (copiado)`. */
  copiedLabel?: string
  /** When `true`, also show a success toast. */
  showSuccessToast?: boolean
  /** Error toast message; pass `false` to silence. */
  onError?: string | false
  /** Visual size. Defaults to `"icon-xs"`. */
  size?: CopyButtonSize
  /** Visual treatment. Defaults to `"ghost"`. */
  variant?: "ghost" | "outline"
  className?: string
}

function labelOf(
  copied: boolean,
  label: string,
  copiedLabel: string | undefined
): string {
  if (!copied) return label
  if (copiedLabel !== undefined) return copiedLabel
  return `${label} (copiado)`
}

/**
 * One-tap clipboard button. Owns the icon-swap, aria-label/`Hint` flip, transient
 * "copied" state, and timer cleanup. Pass `text` (the payload) and `label`
 * (the idle affordance); everything else is a sensible default.
 */
export function CopyButton({
  text,
  label,
  copiedLabel,
  showSuccessToast = false,
  onError,
  size = "icon-xs",
  variant = "ghost",
  className,
}: CopyButtonProps) {
  const { copy, copied } = useCopyToClipboard({ onError })

  const onClick = async () => {
    const ok = await copy(text)
    if (ok && showSuccessToast) {
      notifySuccess("Copiada al portapapeles")
    }
  }

  const Icon = copied ? CheckIcon : CopyIcon
  const displayedLabel = labelOf(copied, label, copiedLabel)
  const iconSizeClassName = size === "icon-xs" ? "size-3.5" : "size-4"

  return (
    <Hint label={displayedLabel}>
      <Button
        type="button"
        variant={variant}
        size={size}
        aria-label={displayedLabel}
        onClick={onClick}
        className={cn("text-muted-foreground", className)}
      >
        <Icon className={iconSizeClassName} />
      </Button>
    </Hint>
  )
}
