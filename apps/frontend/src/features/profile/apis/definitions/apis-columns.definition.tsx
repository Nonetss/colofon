import { createColumnHelper, type RowData } from "@tanstack/react-table"
import { Text } from "@/components/shared/brand/typography"
import { DataTableStatusCell } from "@/components/shared/data-display/data-table-cell-content"
import type { RowActionDescriptor } from "@/components/shared/data-display/row-action-items"
import type { OpenApiItem, SharedOpenApiItem } from "@/features/openapi/manage"
import {
  apiStatus,
  STATUS_ORDER,
} from "@/features/profile/apis/model/api-labels"
import { columnLayoutOf, type DataTableFeatures } from "@/hooks/use-data-table"
import { iconRef } from "@/lib/icon-registry"
import type { SortValue } from "@/lib/sort-rows"

// The two tables of `/me/apis`: the user's APIs and, read-only, the APIs
// shared with them. The identifying
// column and the actions are rendered by the page, which owns the dialogs
// they open.

/** The identifying column of every API table. */
export const API_NAME_COLUMN = "name"
/** The row actions column of the user's own tables. */
export const API_ACTIONS_COLUMN = "actions"

const API_ICON = iconRef("entities", "openApi")

function actionsColumn<TRow extends RowData>() {
  return createColumnHelper<DataTableFeatures, TRow>().display({
    id: API_ACTIONS_COLUMN,
    header: () => <span className="sr-only">Acciones</span>,
    size: 56,
    enableResizing: false,
    meta: {
      label: "Acciones",
      reorderable: false,
      cellClassName: "text-right",
    },
  })
}

function nameColumnMeta(label: string) {
  return {
    label,
    reorderable: false,
    compact: "primary",
    rowRendered: true,
  } as const
}

function Muted({ children }: { children: string }) {
  return (
    <Text tone="muted" className="tabular-nums">
      {children}
    </Text>
  )
}

function descriptionOf(row: { description: string | null }): string {
  if (row.description === null) return "—"
  return row.description
}

function Description({ children }: { children: string }) {
  return (
    <Text tone="muted" className="block truncate" title={children}>
      {children}
    </Text>
  )
}

const api = createColumnHelper<DataTableFeatures, OpenApiItem>()

export const apiColumns = api.columns([
  api.accessor((row) => row.name, {
    id: API_NAME_COLUMN,
    header: "API",
    size: 220,
    minSize: 140,
    enableSorting: true,
    meta: nameColumnMeta("API"),
  }),
  api.accessor((row) => STATUS_ORDER[row.status], {
    id: "status",
    header: "Estado",
    size: 160,
    enableSorting: true,
    meta: { label: "Estado", reorderable: true, compact: "status" },
    cell: (info) => (
      <DataTableStatusCell status={apiStatus(info.row.original.status)} />
    ),
  }),
  api.accessor((row) => descriptionOf(row), {
    id: "description",
    header: "Descripción",
    size: 360,
    minSize: 160,
    enableSorting: true,
    meta: { label: "Descripción", reorderable: true },
    cell: (info) => <Description>{info.getValue()}</Description>,
  }),
  api.accessor((row) => row.operationCount, {
    id: "operations",
    header: "Operaciones",
    size: 120,
    enableSorting: true,
    meta: { label: "Operaciones", reorderable: true },
    cell: (info) => <Muted>{String(info.getValue())}</Muted>,
  }),
  actionsColumn<OpenApiItem>(),
])

export const apiColumnLayout = columnLayoutOf(apiColumns)

export const apiSortValues: Partial<Record<string, SortValue<OpenApiItem>>> = {
  name: (row) => row.name,
  status: (row) => STATUS_ORDER[row.status],
  description: (row) => descriptionOf(row),
  operations: (row) => row.operationCount,
}

export interface ApiRowContext {
  onOperations: (api: OpenApiItem) => void
  onRefresh: (api: OpenApiItem) => void
  onEdit: (api: OpenApiItem) => void
  onDelete: (api: OpenApiItem) => void
}

export const apiActions: RowActionDescriptor<OpenApiItem, ApiRowContext>[] = [
  {
    key: "operations",
    label: "Ver operaciones",
    icon: API_ICON,
    onSelect: (row, ctx) => ctx.onOperations(row),
  },
  {
    key: "refresh",
    label: "Actualizar documento",
    icon: iconRef("actions", "refresh"),
    onSelect: (row, ctx) => ctx.onRefresh(row),
  },
  {
    key: "edit",
    label: "Editar",
    icon: iconRef("actions", "edit"),
    onSelect: (row, ctx) => ctx.onEdit(row),
  },
  {
    key: "delete",
    label: "Eliminar",
    icon: iconRef("actions", "delete"),
    destructive: true,
    onSelect: (row, ctx) => ctx.onDelete(row),
  },
]

const shared = createColumnHelper<DataTableFeatures, SharedOpenApiItem>()

export const sharedApiColumns = shared.columns([
  shared.accessor((row) => row.address, {
    id: API_NAME_COLUMN,
    header: "API",
    size: 240,
    minSize: 160,
    enableSorting: true,
    meta: nameColumnMeta("API"),
  }),
  shared.accessor((row) => STATUS_ORDER[row.status], {
    id: "status",
    header: "Estado",
    size: 160,
    enableSorting: true,
    meta: { label: "Estado", reorderable: true, compact: "status" },
    cell: (info) => (
      <DataTableStatusCell status={apiStatus(info.row.original.status)} />
    ),
  }),
  shared.accessor((row) => descriptionOf(row), {
    id: "description",
    header: "Descripción",
    size: 360,
    minSize: 160,
    enableSorting: true,
    meta: { label: "Descripción", reorderable: true },
    cell: (info) => <Description>{info.getValue()}</Description>,
  }),
  shared.accessor((row) => row.operationCount, {
    id: "operations",
    header: "Operaciones",
    size: 120,
    enableSorting: true,
    meta: { label: "Operaciones", reorderable: true },
    cell: (info) => <Muted>{String(info.getValue())}</Muted>,
  }),
  actionsColumn<SharedOpenApiItem>(),
])

export const sharedApiColumnLayout = columnLayoutOf(sharedApiColumns)

export const sharedApiSortValues: Partial<
  Record<string, SortValue<SharedOpenApiItem>>
> = {
  name: (row) => row.address,
  status: (row) => STATUS_ORDER[row.status],
  description: (row) => descriptionOf(row),
  operations: (row) => row.operationCount,
}

export interface SharedApiRowContext {
  onOperations: (api: SharedOpenApiItem) => void
}

export const sharedApiActions: RowActionDescriptor<
  SharedOpenApiItem,
  SharedApiRowContext
>[] = [
  {
    key: "operations",
    label: "Ver operaciones",
    icon: API_ICON,
    onSelect: (row, ctx) => ctx.onOperations(row),
  },
]
