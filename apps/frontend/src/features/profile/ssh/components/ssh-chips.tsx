import { Text } from "@/components/shared/brand/typography"
import { Badge } from "@/components/ui/badge"
import { type IconRef, resolveIconRef } from "@/lib/icon-registry"

function ChipIcon({ icon }: { icon: IconRef | undefined }) {
  if (icon === undefined) return null
  const Icon = resolveIconRef(icon)
  return <Icon className="size-3 shrink-0" />
}

/**
 * Names as small outlined chips, each with the same icon; a dash when there
 * are none. For the groups, servers and organizations in the SSH tables.
 */
export function SshChips({ names, icon }: { names: string[]; icon?: IconRef }) {
  if (names.length === 0) {
    return (
      <Text tone="muted" aria-label="Ninguno">
        —
      </Text>
    )
  }
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {names.map((name) => (
        <Badge key={name} variant="outline" className="max-w-full font-mono">
          <ChipIcon icon={icon} />
          <span className="truncate">{name}</span>
        </Badge>
      ))}
    </span>
  )
}
