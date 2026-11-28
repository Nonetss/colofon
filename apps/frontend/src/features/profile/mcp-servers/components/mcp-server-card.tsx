import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { StatusTag } from "@/components/shared/data-display/status-dot"
import { Hint } from "@/components/shared/feedback/hint"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { McpServerShareDialog } from "@/features/profile/mcp-servers/components/mcp-server-share-dialog"
import { useMcpServerRestart } from "@/features/profile/mcp-servers/hooks/use-mcp-servers"
import {
  sharingLabel,
  statusLabel,
  statusTone,
  toolCountLabel,
} from "@/features/profile/mcp-servers/model/mcp-server-labels"
import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import { getIcon } from "@/lib/icon-registry"

const McpServerIcon = getIcon("entities", "mcpServer")
const RefreshIcon = getIcon("actions", "refresh")
const OrganizationIcon = getIcon("entities", "organization")

function stderrToggleLabel(open: boolean): string {
  if (open) return "Ocultar la salida de error"
  return "Ver la salida de error"
}

/** One hosted server: its state, what it last wrote to stderr, its shares. */
export function McpServerCard({ server }: { server: McpServerItem }) {
  const restart = useMcpServerRestart()
  const [shareOpen, setShareOpen] = useState(false)
  const [stderrOpen, setStderrOpen] = useState(false)
  const { state } = server
  const tools = toolCountLabel(server)

  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex min-w-0 items-center gap-2">
          <McpServerIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Text variant="title" className="truncate font-mono">
            {server.name}
          </Text>
        </CardTitle>
        <CardAction className="flex items-center">
          <Hint label="Compartir">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Compartir ${server.name}`}
              onClick={() => setShareOpen(true)}
            >
              <OrganizationIcon className="size-3.5" />
            </Button>
          </Hint>
          <Hint label="Reiniciar">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Reiniciar ${server.name}`}
              disabled={restart.isPending}
              onClick={() => restart.mutate(server.id)}
            >
              <RefreshIcon className="size-3.5" />
            </Button>
          </Hint>
        </CardAction>
      </CardHeader>

      <CardContent className="flex flex-1 flex-col gap-3 px-4">
        <div className="flex flex-col gap-1">
          <Text variant="label" tone="muted">
            Comando
          </Text>
          <Text variant="data" className="truncate">
            {server.command}
          </Text>
        </div>
        <div className="flex flex-col gap-1">
          <Text variant="label" tone="muted">
            Compartido con
          </Text>
          <Text variant="compact">{sharingLabel(server)}</Text>
        </div>
        {state.failure !== null && (
          <Text as="p" variant="compact" tone="destructive">
            {state.failure}
          </Text>
        )}
        {state.stderr.length > 0 && (
          <div className="flex flex-col items-start gap-2">
            <Button
              variant="link"
              size="sm"
              className="h-auto p-0"
              aria-expanded={stderrOpen}
              onClick={() => setStderrOpen((open) => !open)}
            >
              {stderrToggleLabel(stderrOpen)}
            </Button>
            {stderrOpen && (
              <pre className="max-h-64 w-full overflow-auto rounded-md border bg-muted/40 p-3 font-mono text-xs leading-relaxed">
                {state.stderr.join("\n")}
              </pre>
            )}
          </div>
        )}
      </CardContent>

      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <StatusTag dotTone={statusTone(state.status)} className="mr-auto">
          {statusLabel(state.status)}
        </StatusTag>
        {tools !== null && (
          <Text variant="meta-sm" tone="muted">
            {tools}
          </Text>
        )}
      </CardFooter>

      {shareOpen && (
        <McpServerShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          server={server}
        />
      )}
    </Card>
  )
}
