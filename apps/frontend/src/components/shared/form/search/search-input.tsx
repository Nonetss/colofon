import type { KeyboardEvent } from "react"
import { Input } from "@/components/ui/input"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const SearchIcon = getIcon("views", "search")

export function SearchInput({
  id,
  value,
  onValueChange,
  placeholder,
  label,
  className,
  onKeyDown,
}: {
  id?: string
  /** Accessible name when no visible `<label>` points at the input. */
  label?: string
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  className?: string
  /** Keys pressed in the field (Escape to clear it, Enter to apply…). */
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void
}) {
  return (
    <div className={cn("relative", className)}>
      <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <Input
        id={id}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        onKeyDown={onKeyDown}
        className="h-9 pl-8"
      />
    </div>
  )
}
