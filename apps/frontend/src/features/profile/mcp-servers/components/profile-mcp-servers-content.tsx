import { useMemo, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { DataTableIdentityCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table/data-table-view"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { HeroCount, PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { ResourceOverview } from "@/components/shared/resource/resource-overview"
import { Button } from "@/components/ui/button"
import { McpConfigSheet } from "@/features/profile/mcp-servers/components/config/mcp-config-sheet"
import { McpServerDetailSheet } from "@/features/profile/mcp-servers/components/server/mcp-server-detail-sheet"
import { McpServerShareDialog } from "@/features/profile/mcp-servers/components/server/mcp-server-share-dialog"
import {
  MCP_SERVER_DEFAULT_SORT,
  MCP_SERVER_NAME_COLUMN,
  MCP_SERVER_SORT_KEYS,
  type McpServersRowContext,
  mcpServerActions,
  mcpServerColumnLayout,
  mcpServerColumns,
  mcpServerSortValues,
} from "@/features/profile/mcp-servers/definitions/mcp-server-columns.definition"
import {
  useMcpServerRestart,
  useMcpServersList,
  useMcpServersStatus,
} from "@/features/profile/mcp-servers/hooks/use-mcp-servers"
import { mcpServerTexts } from "@/features/profile/mcp-servers/model/mcp-server-search"
import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import { useColumnPreferences } from "@/hooks/data-table/use-column-preferences"
import {
  columnPreferenceProps,
  useDataTable,
} from "@/hooks/data-table/use-data-table"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { useSearchRows } from "@/hooks/search/use-search-rows"
import { useTextQueryParam } from "@/hooks/url/use-query-param"
import { useSortQueryParam } from "@/hooks/url/use-sort-query-param"
import { sortRows } from "@/lib/data-table/sort-rows"
import { getIcon } from "@/lib/icons/registry"

const McpServerIcon = getIcon("entities", "mcpServer")
const SettingsIcon = getIcon("actions", "settings")

const NO_SERVERS: McpServerItem[] = []

function serversOf(
  data: { servers: McpServerItem[] } | undefined
): McpServerItem[] {
  if (data === undefined) return NO_SERVERS
  return data.servers
}

function countLabel(count: number): string {
  if (count === 1) return "servidor"
  return "servidores"
}

/** The server a sheet is about, live from the list; null once it's gone. */
function serverById(
  servers: McpServerItem[],
  id: string | null
): McpServerItem | null {
  if (id === null) return null
  const found = servers.find((server) => server.id === id)
  if (found === undefined) return null
  return found
}

/**
 * The admin's hosted servers once the runner is configured: a table with
 * each one's state, a sheet with its tools, and the JSON that installs them
 * in a sheet of its own.
 */
function McpServersOverview() {
  const list = useMcpServersList(true)
  const restart = useMcpServerRestart()
  const [configOpen, setConfigOpen] = useState(false)
  const detailDialog = useTargetDialog<string>()
  const shareDialog = useTargetDialog<string>()

  const servers = serversOf(list.data)
  const rowContext: McpServersRowContext = {
    onOpen: (server) => detailDialog.open(server.id),
    onShare: (server) => shareDialog.open(server.id),
    onRestart: (server) => restart.mutate(server.id),
  }
  const preferences = useColumnPreferences(
    "profile-mcp-servers",
    mcpServerColumnLayout
  )
  const [sorting, setSorting] = useSortQueryParam(
    MCP_SERVER_SORT_KEYS,
    MCP_SERVER_DEFAULT_SORT
  )
  const [query, setQuery] = useTextQueryParam("q", "")
  const shown = useSearchRows(servers, query, mcpServerTexts)
  const rows = useMemo(
    () => sortRows(shown, sorting, mcpServerSortValues),
    [shown, sorting]
  )
  const table = useDataTable({
    data: rows,
    columns: mcpServerColumns,
    getRowId: (server) => server.id,
    sorting,
    onSortingChange: setSorting,
    ...columnPreferenceProps(preferences),
  })
  const sharing = serverById(servers, shareDialog.target)

  return (
    <>
      <ResourceOverview
        maxWidth="full"
        surface="profile-mcp-servers"
        heroMeta={
          <HeroCount
            segments={[
              { count: servers.length, label: countLabel(servers.length) },
            ]}
          />
        }
        heroAction={
          <Button variant="outline" onClick={() => setConfigOpen(true)}>
            <SettingsIcon className="size-4" />
            Editar configuración
          </Button>
        }
        heroChildren={
          <div className="space-y-3">
            <Text
              as="p"
              variant="compact"
              tone="muted"
              className="border-y py-3 leading-relaxed"
            >
              Cada servidor corre en el ejecutor de MCP del sitio y arranca la
              primera vez que se usa. Tus agentes, y los de las organizaciones
              con las que lo compartas, lo usan desde el MCP del sitio con
              mcp_servers, mcp_tools y mcp_call, sin instalar nada.
            </Text>
            {list.data?.runnerReachable === false && (
              <Text as="p" variant="compact" tone="destructive">
                El ejecutor de MCP no responde: el estado de los servidores es
                desconocido.
              </Text>
            )}
          </div>
        }
        filters={
          servers.length > 0 && (
            <SearchInput
              label="Buscar servidores MCP"
              placeholder="Buscar por nombre o comando"
              value={query}
              onValueChange={setQuery}
              className="max-w-sm"
            />
          )
        }
        query={{
          data: list.data,
          isPending: list.isPending,
          isError: list.isError,
          refetch: list.refetch,
        }}
        loading="Cargando servidores..."
        error={{
          icon: <McpServerIcon className="size-6" />,
          title: "No se pudieron cargar tus servidores MCP",
        }}
        isEmpty={() => shown.length === 0}
        hasActiveFilters={servers.length > 0 && query.trim() !== ""}
        filteredEmpty={{
          icon: <McpServerIcon className="size-6" />,
          title: "Ningún servidor coincide",
          description: `No hay servidores que contengan “${query.trim()}”.`,
          onClear: () => setQuery(""),
          clearLabel: "Borrar la búsqueda",
        }}
        empty={{
          icon: <McpServerIcon className="size-6" />,
          title: "Aún no tienes ninguno",
          description:
            "Añádelos en la configuración, con el mismo JSON que usarías en VS Code o Cursor.",
          action: (
            <Button onClick={() => setConfigOpen(true)}>
              Añadir servidores
            </Button>
          ),
        }}
      >
        {() => (
          <DataTableView
            table={table}
            label="Tus servidores MCP"
            idPrefix="profile-mcp-servers"
            onResetColumns={preferences.reset}
            renderControl={(server, columnId) => {
              if (columnId === MCP_SERVER_NAME_COLUMN) {
                return (
                  <DataTableIdentityCell
                    primary={<span className="font-mono">{server.name}</span>}
                    secondary={server.command}
                    onOpen={() => detailDialog.open(server.id)}
                    label={server.name}
                  />
                )
              }
              return (
                <RowActions
                  actions={mcpServerActions}
                  item={server}
                  context={rowContext}
                  accessibleLabel={server.name}
                />
              )
            }}
          />
        )}
      </ResourceOverview>

      <McpConfigSheet open={configOpen} onOpenChange={setConfigOpen} />

      <McpServerDetailSheet
        server={serverById(servers, detailDialog.target)}
        onOpenChange={detailDialog.dialogProps.onOpenChange}
        onShare={(server) => shareDialog.open(server.id)}
      />

      {sharing !== null && (
        <McpServerShareDialog
          key={sharing.id}
          open
          onOpenChange={shareDialog.dialogProps.onOpenChange}
          server={sharing}
        />
      )}
    </>
  )
}

/**
 * The admin's hosted MCP servers, or why the section is off: without the
 * runner's address and token the backend can't run them.
 */
export function ProfileMcpServersContent() {
  const status = useMcpServersStatus()
  if (status.data?.enabled === true) return <McpServersOverview />

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero surface="profile-mcp-servers" />
        <QueryState
          query={status}
          loading="Cargando..."
          error={{
            title: "No se pudo saber si los servidores MCP están activados.",
          }}
        >
          {() => (
            <StateCard title="El ejecutor de MCP no está configurado en este servidor (faltan MCP_RUNNER_URL y MCP_RUNNER_TOKEN)." />
          )}
        </QueryState>
      </div>
    </PageShell>
  )
}
