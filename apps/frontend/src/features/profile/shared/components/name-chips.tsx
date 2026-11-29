import { Text } from "@/components/shared/brand/typography"
import { Hint } from "@/components/shared/feedback/hint"
import { Badge, badgeVariants } from "@/components/ui/badge"
import { type IconRef, resolveIconRef } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

/** Chips shown before the rest fold into a "+N" chip. */
const VISIBLE_CHIPS = 3

/** `mac2` before `mac10`: names compared with their numbers as numbers. */
const naturalOrder = new Intl.Collator("es", { numeric: true })

function ChipIcon({ icon }: { icon: IconRef | undefined }) {
  if (icon === undefined) return null
  const Icon = resolveIconRef(icon)
  return <Icon className="size-3 shrink-0" />
}

/** The names a "+N" chip stands for, wrapped in its bubble. */
function HiddenNames({ names }: { names: string[] }) {
  return (
    <span className="block max-w-80 font-mono leading-relaxed">
      {names.join(", ")}
    </span>
  )
}

/**
 * Names as small outlined chips on one line, each with the same icon, in
 * natural order; past the first few, a "+N" chip lists the rest on hover or
 * focus. A dash when there are none. For the groups, servers and
 * organizations in the SSH and API tables, where one credential may serve
 * dozens of servers.
 */
export function NameChips({
  names,
  icon,
}: {
  names: string[]
  icon?: IconRef
}) {
  if (names.length === 0) {
    return (
      <Text tone="muted" aria-label="Ninguno">
        —
      </Text>
    )
  }
  const sorted = names.toSorted(naturalOrder.compare)
  const shown = sorted.slice(0, VISIBLE_CHIPS)
  const hidden = sorted.slice(VISIBLE_CHIPS)
  return (
    <span className="flex min-w-0 items-center gap-1 overflow-hidden">
      {shown.map((name) => (
        <Badge
          key={name}
          variant="outline"
          className="min-w-0 shrink font-mono"
        >
          <ChipIcon icon={icon} />
          <span className="truncate">{name}</span>
        </Badge>
      ))}
      {hidden.length > 0 && (
        <Hint label={<HiddenNames names={hidden} />}>
          <button
            type="button"
            aria-label={`Y ${hidden.length} más: ${hidden.join(", ")}`}
            className={cn(
              badgeVariants({ variant: "secondary" }),
              "shrink-0 cursor-default font-mono tabular-nums"
            )}
          >
            +{hidden.length}
          </button>
        </Hint>
      )}
    </span>
  )
}
