import { createColumnHelper } from "@tanstack/react-table"
import { Text } from "@/components/shared/brand/typography"
import { DataTableStatusCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import type { RowActionDescriptor } from "@/components/shared/data-display/row-actions/row-action-items"
import {
  sharingLabel,
  statusLabel,
  statusOf,
} from "@/features/profile/mcp-servers/model/mcp-server-labels"
import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import {
  columnLayoutOf,
  type DataTableFeatures,
} from "@/hooks/data-table/use-data-table"
import type { SortOrdering } from "@/hooks/url/use-sort-query-param"
import type { SortValue } from "@/lib/data-table/sort-rows"
import { iconRef } from "@/lib/icons/registry"

export interface McpServersRowContext {
  onOpen: (server: McpServerItem) => void
  onShare: (server: McpServerItem) => void
  onRestart: (server: McpServerItem) => void
}

/** The identifying column: the row renders it, as it opens the sheet. */
export const MCP_SERVER_NAME_COLUMN = "name"

export const MCP_SERVER_SORT_KEYS = ["name", "status", "toolCount"] as const

export type McpServerSortKey = (typeof MCP_SERVER_SORT_KEYS)[number]

/** `mcpServer.list`'s own order. */
export const MCP_SERVER_DEFAULT_SORT: SortOrdering<McpServerSortKey> = {
  sort: "name",
  order: "asc",
}

const helper = createColumnHelper<DataTableFeatures, McpServerItem>()

export const mcpServerColumns = helper.columns([
  helper.accessor((server) => server.name, {
    id: MCP_SERVER_NAME_COLUMN,
    header: "Nombre",
    size: 260,
    minSize: 160,
    enableSorting: true,
    meta: {
      label: "Nombre",
      reorderable: false,
      compact: "primary",
      rowRendered: true,
    },
  }),
  helper.accessor((server) => statusLabel(server.state.status), {
    id: "status",
    header: "Estado",
    size: 150,
    enableSorting: true,
    meta: { label: "Estado", reorderable: true },
    cell: (info) => (
      <DataTableStatusCell status={statusOf(info.row.original)} />
    ),
  }),
  helper.accessor((server) => server.state.toolCount, {
    id: "toolCount",
    header: "Herramientas",
    size: 130,
    enableSorting: true,
    meta: {
      label: "Herramientas",
      reorderable: true,
      cellClassName: "text-right tabular-nums",
      headerClassName: "text-right",
    },
    cell: (info) => (
      <Text tone="muted" className="tabular-nums">
        {toolCountCell(info.row.original.state.toolCount)}
      </Text>
    ),
  }),
  helper.accessor((server) => sharingLabel(server), {
    id: "sharing",
    header: "Compartido con",
    size: 200,
    meta: { label: "Compartido con", reorderable: true },
  }),
  helper.display({
    id: "actions",
    header: () => <span className="sr-only">Acciones</span>,
    size: 64,
    enableResizing: false,
    meta: {
      label: "Acciones",
      reorderable: false,
      cellClassName: "text-right",
    },
  }),
])

/** A count the runner only knows once the server has started. */
function toolCountCell(count: number | null): string {
  if (count === null) return "—"
  return String(count)
}

export const mcpServerColumnLayout = columnLayoutOf(mcpServerColumns)

const STATUS_ORDER = {
  failed: 0,
  starting: 1,
  running: 2,
  stopped: 3,
  unknown: 4,
}

export const mcpServerSortValues: Partial<
  Record<McpServerSortKey, SortValue<McpServerItem>>
> = {
  name: (server) => server.name,
  status: (server) => STATUS_ORDER[server.state.status],
  toolCount: (server) => server.state.toolCount,
}

export const mcpServerActions: RowActionDescriptor<
  McpServerItem,
  McpServersRowContext
>[] = [
  {
    key: "open",
    label: "Ver herramientas",
    icon: iconRef("entities", "mcpServer"),
    onSelect: (server, ctx) => ctx.onOpen(server),
  },
  {
    key: "share",
    label: "Compartir",
    icon: iconRef("entities", "organization"),
    onSelect: (server, ctx) => ctx.onShare(server),
  },
  {
    key: "restart",
    label: "Reiniciar",
    icon: iconRef("actions", "refresh"),
    onSelect: (server, ctx) => ctx.onRestart(server),
  },
]
