import { DataTableIdentityCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table/data-table-view"
import { FilteredEmpty } from "@/components/shared/data-display/list/filtered-empty"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { StateCard } from "@/components/shared/feedback/state-card"
import type { OpenApiItem, SharedOpenApiItem } from "@/features/openapi/manage"
import {
  API_ACTIONS_COLUMN,
  API_NAME_COLUMN,
  type ApiRowContext,
  apiActions,
  apiColumnLayout,
  apiColumns,
  apiSortValues,
  type SharedApiRowContext,
  sharedApiActions,
  sharedApiColumnLayout,
  sharedApiColumns,
  sharedApiSortValues,
} from "@/features/profile/apis/definitions/apis-columns.definition"
import {
  apiTexts,
  sharedApiTexts,
} from "@/features/profile/apis/model/api-search"
import { TableSection } from "@/features/profile/shared"
import { useLocalDataTable } from "@/hooks/data-table/use-data-table"
import { useSearchRows } from "@/hooks/search/use-search-rows"
import { formatRelativeDay } from "@/lib/format/date-time"
import { getIcon } from "@/lib/icons/registry"

const ApiIcon = getIcon("entities", "openApi")
const OrganizationIcon = getIcon("entities", "organization")

/** What an API row shows under its name: a failed refresh, or what it is for. */
function secondaryOf(api: OpenApiItem): string | null {
  if (api.fetchError !== null && api.fetchErrorAt !== null) {
    return `Última actualización fallida (${formatRelativeDay(api.fetchErrorAt)}): ${api.fetchError}`
  }
  return api.description
}

function OwnApis({
  apis,
  context,
  onClearSearch,
}: {
  apis: OpenApiItem[]
  context: ApiRowContext
  onClearSearch: () => void
}) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-apis",
    rows: apis,
    columns: apiColumns,
    layout: apiColumnLayout,
    getRowId: (api) => api.id,
    sortValues: apiSortValues,
  })
  return (
    <DataTableView
      table={table}
      label="Tus APIs"
      idPrefix="profile-apis"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      emptyMessage={
        <FilteredEmpty
          message="Ninguna API coincide con la búsqueda."
          onClear={onClearSearch}
          clearLabel="Borrar la búsqueda"
        />
      }
      rowState={(api) => ({ muted: api.status !== "usable" })}
      renderControl={(api, columnId) => {
        if (columnId === API_NAME_COLUMN) {
          return (
            <DataTableIdentityCell
              leading={
                <ApiIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              }
              primary={<span className="font-mono">{api.name}</span>}
              secondary={secondaryOf(api)}
              onOpen={() => context.onEdit(api)}
              label={`Editar ${api.name}`}
            />
          )
        }
        if (columnId !== API_ACTIONS_COLUMN) return null
        return (
          <RowActions
            actions={apiActions}
            item={api}
            context={context}
            accessibleLabel={api.name}
          />
        )
      }}
    />
  )
}

function SharedApis({
  apis,
  context,
}: {
  apis: SharedOpenApiItem[]
  context: SharedApiRowContext
}) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-shared-apis",
    rows: apis,
    columns: sharedApiColumns,
    layout: sharedApiColumnLayout,
    getRowId: (api) => api.address,
    sortValues: sharedApiSortValues,
  })
  return (
    <DataTableView
      table={table}
      label="APIs compartidas contigo"
      idPrefix="profile-shared-apis"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      renderControl={(api, columnId) => {
        if (columnId === API_NAME_COLUMN) {
          return (
            <DataTableIdentityCell
              leading={
                <OrganizationIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              }
              primary={<span className="font-mono">{api.address}</span>}
              secondary={api.description}
              onOpen={() => context.onOperations(api)}
              label={`Ver las operaciones de ${api.address}`}
            />
          )
        }
        if (columnId !== API_ACTIONS_COLUMN) return null
        return (
          <RowActions
            actions={sharedApiActions}
            item={api}
            context={context}
            accessibleLabel={api.address}
          />
        )
      }}
    />
  )
}

/** The user's APIs and, read-only, those shared with them. */
export function ApiTables({
  apis,
  shared,
  query,
  onClearSearch,
  context,
  sharedContext,
}: {
  apis: OpenApiItem[]
  shared: SharedOpenApiItem[]
  /** The page's search; blank shows every API. */
  query: string
  onClearSearch: () => void
  context: ApiRowContext
  sharedContext: SharedApiRowContext
}) {
  const shownApis = useSearchRows(apis, query, apiTexts)
  const shownShared = useSearchRows(shared, query, sharedApiTexts)
  return (
    <div className="flex flex-col gap-8">
      {apis.length === 0 && (
        <StateCard
          icon={<ApiIcon className="size-6" />}
          title="Aún no tienes APIs"
          description="Da de alta una con la dirección de su documento OpenAPI y, si la necesita, su API key."
        />
      )}
      {apis.length > 0 && (
        <OwnApis
          apis={shownApis}
          context={context}
          onClearSearch={onClearSearch}
        />
      )}
      {shownShared.length > 0 && (
        <TableSection
          title="Compartidas contigo"
          count={shownShared.length}
          description="APIs que te comparten tus organizaciones. Tu IA las llama por su dirección completa con su credencial, sin verla; solo su propietario las edita."
        >
          <SharedApis apis={shownShared} context={sharedContext} />
        </TableSection>
      )}
    </div>
  )
}
