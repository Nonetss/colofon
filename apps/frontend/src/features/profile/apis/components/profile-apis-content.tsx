import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { HeroCount, PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  ApiFormDialog,
  ApiOperationsSheet,
  type OpenApiItem,
  type OperationsTarget,
  useOpenApiDelete,
  useOpenApiRefresh,
  useOpenApisList,
} from "@/features/openapi/manage"
import { ApiTables } from "@/features/profile/apis/components/api-tables"
import { useEditDialog } from "@/hooks/dialog/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { useTextQueryParam } from "@/hooks/url/use-query-param"
import { getIcon } from "@/lib/icons/registry"

const AddIcon = getIcon("actions", "add")

function countLabel(count: number): string {
  if (count === 1) return "API"
  return "APIs"
}

/**
 * The user's APIs on their profile: the HTTP APIs an AI connected to the
 * MCP calls from their OpenAPI documents, each with its own API key, which
 * only this page writes.
 */
export function ProfileApisContent() {
  const apis = useOpenApisList()
  const enabled = apis.data?.enabled === true
  const apiCount = apis.data?.apis.length ?? 0

  const [query, setQuery] = useTextQueryParam("q", "")
  const sharedCount = apis.data?.shared.length ?? 0
  const searchable = enabled && apiCount + sharedCount > 0

  const deleteApi = useOpenApiDelete()
  const refreshApi = useOpenApiRefresh()
  const apiDialog = useEditDialog<OpenApiItem>()
  const operationsSheet = useTargetDialog<OperationsTarget>()

  const confirmApi = useTargetConfirmDialog<OpenApiItem>({
    title: "Eliminar API",
    description: (api) =>
      `Esta acción no se puede deshacer. Se borra con su API key, y los agentes dejan de poder llamar a "${api.name}", también los de las organizaciones con las que la compartes.`,
    confirmLabel: "Eliminar",
    onConfirm: (api) => deleteApi.mutateAsync({ id: api.id }),
  })

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero
          surface="profile-apis"
          meta={
            <HeroCount
              segments={[{ count: apiCount, label: countLabel(apiCount) }]}
            />
          }
          action={
            enabled && (
              <Button variant="outline" onClick={apiDialog.openCreate}>
                <AddIcon className="size-4" />
                Nueva API
              </Button>
            )
          }
        />

        {searchable && (
          <SearchInput
            label="Buscar APIs"
            placeholder="Buscar por nombre, descripción o URL"
            value={query}
            onValueChange={setQuery}
            className="max-w-sm"
          />
        )}

        <QueryState
          query={apis}
          loading="Cargando tus APIs..."
          error={{ title: "No se pudieron cargar tus APIs." }}
        >
          {(apiList) => {
            if (!apiList.enabled) {
              return (
                <StateCard title="Las APIs no están configuradas en este servidor (falta SECRETS_ENCRYPTION_KEY)." />
              )
            }
            return (
              <ApiTables
                apis={apiList.apis}
                shared={apiList.shared}
                query={query}
                onClearSearch={() => setQuery("")}
                context={{
                  onOperations: operationsSheet.open,
                  onRefresh: (api) =>
                    void refreshApi
                      .mutateAsync({ id: api.id })
                      .catch(() => undefined),
                  onEdit: apiDialog.openEdit,
                  onDelete: confirmApi.open,
                }}
                sharedContext={{ onOperations: operationsSheet.open }}
              />
            )
          }}
        </QueryState>

        <ApiFormDialog {...apiDialog.dialogProps} api={apiDialog.editing} />
        <ApiOperationsSheet
          {...operationsSheet.dialogProps}
          api={operationsSheet.target}
        />
        <ConfirmDialog {...confirmApi.confirmDialogProps} />
      </div>
    </PageShell>
  )
}
