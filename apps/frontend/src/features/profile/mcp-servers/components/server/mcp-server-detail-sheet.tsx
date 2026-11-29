import { Text, textVariants } from "@/components/shared/brand/typography"
import { DataTableStatusCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { QueryState } from "@/components/shared/feedback/query-state"
import { SectionHeading } from "@/components/shared/layout/section-heading"
import { Button } from "@/components/ui/button"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { McpToolList } from "@/features/profile/mcp-servers/components/server/mcp-tool-list"
import {
  useMcpServerRestart,
  useMcpServerTools,
} from "@/features/profile/mcp-servers/hooks/use-mcp-servers"
import {
  sharingLabel,
  statusOf,
} from "@/features/profile/mcp-servers/model/mcp-server-labels"
import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import { formatDateTime } from "@/lib/format/date-time"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const RefreshIcon = getIcon("actions", "refresh")
const OrganizationIcon = getIcon("entities", "organization")

function titleOf(server: McpServerItem | null): string {
  if (server === null) return "Servidor MCP"
  return server.name
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text variant="compact" className="wrap-break-word">
        {value}
      </Text>
    </div>
  )
}

function ServerSummary({
  server,
  onShare,
}: {
  server: McpServerItem
  onShare: (server: McpServerItem) => void
}) {
  const restart = useMcpServerRestart()
  const { state } = server

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <DataTableStatusCell status={statusOf(server)} />
        {state.startedAt !== null && (
          <Text variant="meta-sm" tone="muted">
            desde {formatDateTime(state.startedAt)}
          </Text>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => onShare(server)}>
            <OrganizationIcon className="size-4" />
            Compartir
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={restart.isPending}
            onClick={() => restart.mutate(server.id)}
          >
            <RefreshIcon className="size-4" />
            Reiniciar
          </Button>
        </div>
      </div>
      {state.failure !== null && (
        <Text
          as="p"
          variant="compact"
          tone="destructive"
          className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2"
        >
          {state.failure}
        </Text>
      )}
      <div className="grid gap-4 @md:grid-cols-2">
        <Field label="Comando" value={server.command} />
        <Field label="Compartido con" value={sharingLabel(server)} />
      </div>
    </section>
  )
}

function ServerTools({ serverId }: { serverId: string }) {
  const tools = useMcpServerTools(serverId)
  const count = tools.data?.tools.length

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading as="h3" title="Herramientas" count={count} />
      <QueryState
        query={tools}
        loading="Arrancando el servidor y pidiéndole sus herramientas..."
        error={{
          title: "No se pudieron leer sus herramientas.",
          description: tools.error?.message,
        }}
        isEmpty={(read) => read.tools.length === 0}
        empty={{ title: "Este servidor no declara ninguna herramienta." }}
      >
        {(read) => <McpToolList tools={read.tools} />}
      </QueryState>
    </section>
  )
}

function ServerOutput({ lines }: { lines: string[] }) {
  return (
    <section className="flex flex-col gap-3">
      <SectionHeading as="h3" title="Salida del proceso" />
      <Text as="p" variant="compact" tone="muted">
        Lo último que escribió en stderr. Muchos servidores registran ahí su
        actividad normal, no solo los errores.
      </Text>
      <pre className="max-h-72 overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all">
        {lines.join("\n")}
      </pre>
    </section>
  )
}

interface McpServerDetailSheetProps {
  /** The server, live from the list so its state keeps refreshing. */
  server: McpServerItem | null
  onOpenChange: (open: boolean) => void
  onShare: (server: McpServerItem) => void
}

/**
 * One hosted server: its state, how it runs, the tools it declares (reading
 * them starts it) and what it last wrote to stderr.
 */
export function McpServerDetailSheet({
  server,
  onOpenChange,
  onShare,
}: McpServerDetailSheetProps) {
  return (
    <Sheet
      open={server !== null}
      onOpenChange={(open) => {
        if (!open) onOpenChange(false)
      }}
    >
      <SheetContent className="@container w-full gap-0 overflow-y-auto sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle
            className={cn(textVariants({ role: "display" }), "font-mono")}
          >
            {titleOf(server)}
          </SheetTitle>
          <SheetDescription className={textVariants({ role: "compact" })}>
            Servidor MCP alojado. Tus agentes lo usan a través del MCP del sitio
            con mcp_tools y mcp_call.
          </SheetDescription>
        </SheetHeader>
        {server !== null && (
          <div className="flex flex-col gap-8 px-4 pb-6">
            <ServerSummary server={server} onShare={onShare} />
            <ServerTools serverId={server.id} />
            {server.state.stderr.length > 0 && (
              <ServerOutput lines={server.state.stderr} />
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
