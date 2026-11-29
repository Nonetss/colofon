import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useSshServerUsage } from "@/features/ssh/manage/hooks/use-ssh"
import type {
  SshServerItem,
  SshUsageEntry,
} from "@/features/ssh/manage/model/types"
import { useInfiniteScroll } from "@/hooks/scroll/use-infinite-scroll"
import { formatDateTime, formatDurationMs } from "@/lib/format/date-time"

const OUTCOME_LABELS = {
  ran: "Ejecutado",
  timeout: "Tiempo agotado",
  refused: "Rechazado",
  failed: "Fallido",
} satisfies Record<SshUsageEntry["outcome"], string>

function resultLabel(entry: SshUsageEntry): string {
  const outcome = OUTCOME_LABELS[entry.outcome]
  if (entry.exitCode !== null) return `${outcome} · código ${entry.exitCode}`
  if (entry.signal !== null) return `${outcome} · ${entry.signal}`
  return outcome
}

function timing(entry: SshUsageEntry): string {
  const when = formatDateTime(entry.createdAt)
  if (entry.durationMs === null) return when
  return `${when} · ${formatDurationMs(entry.durationMs)}`
}

function callerLabel(entry: SshUsageEntry): string {
  if (entry.user === null) return "Usuario eliminado"
  return `Por ${entry.user.name}`
}

function originLabel(entry: SshUsageEntry): string {
  if (entry.apiKeyId === null) return "Sesión web"
  return "API key"
}

function toneOf(entry: SshUsageEntry): "muted" | "destructive" {
  if (entry.outcome === "ran" && entry.exitCode === 0) return "muted"
  return "destructive"
}

function UsageRow({ entry }: { entry: SshUsageEntry }) {
  return (
    <li className="flex flex-col gap-1 py-3">
      <Text variant="data" className="break-all">
        {entry.command}
      </Text>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        <Text variant="meta-sm" tone={toneOf(entry)}>
          {resultLabel(entry)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {timing(entry)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {callerLabel(entry)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {originLabel(entry)}
        </Text>
        <Text variant="meta-sm" tone="muted">
          {entry.serverName}
        </Text>
      </div>
      {entry.detail !== null && (
        <Text as="p" variant="meta-sm" tone="muted" className="wrap-break-word">
          {entry.detail}
        </Text>
      )}
    </li>
  )
}

function UsageList({ serverId }: { serverId: string | null }) {
  const usage = useSshServerUsage(serverId)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const entries = usage.data?.pages.flatMap((page) => page.entries) ?? []
  const loadMore = () => {
    if (usage.hasNextPage && !usage.isFetchingNextPage) {
      void usage.fetchNextPage()
    }
  }
  const sentinelRef = useInfiniteScroll(
    scroller,
    loadMore,
    usage.hasNextPage === true
  )

  if (usage.isPending) {
    return (
      <Text as="p" variant="compact" tone="muted">
        Cargando el uso...
      </Text>
    )
  }
  if (usage.isError) {
    return (
      <Text as="p" variant="compact" tone="destructive">
        No se pudo cargar el uso.
      </Text>
    )
  }
  if (entries.length === 0) {
    return (
      <Text as="p" variant="compact" tone="muted">
        Ningún agente ha ejecutado nada en él todavía.
      </Text>
    )
  }
  return (
    <div ref={setScroller} className="min-h-0 flex-1 overflow-y-auto">
      <ul className="divide-y">
        {entries.map((entry) => (
          <UsageRow key={entry.id} entry={entry} />
        ))}
      </ul>
      <div ref={sentinelRef} />
    </div>
  )
}

/** A server's recent commands through the MCP, newest first. */
export function SshServerUsageSheet({
  open,
  onOpenChange,
  server,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: SshServerItem | null
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Uso de {server?.name}</SheetTitle>
          <SheetDescription>
            Los comandos de los agentes en este servidor en los últimos 90 días,
            también los de los miembros de las organizaciones con las que
            compartes sus grupos. Sin su entrada ni su salida.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4 pb-4">
          <UsageList serverId={server?.id ?? null} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
