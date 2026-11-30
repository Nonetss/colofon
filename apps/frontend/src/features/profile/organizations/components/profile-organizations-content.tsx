import { useMemo } from "react"
import { Text } from "@/components/shared/brand/typography"
import { DataTableIdentityCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table/data-table-view"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { HeroCount } from "@/components/shared/layout/page-hero"
import { ResourceOverview } from "@/components/shared/resource/resource-overview"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { OrganizationDetailSheet } from "@/features/profile/organizations/components/organization/organization-detail-sheet"
import { OrganizationFormDialog } from "@/features/profile/organizations/components/organization/organization-form-dialog"
import { ReceivedInvitations } from "@/features/profile/organizations/components/received-invitations"
import {
  type MyOrganizationsRowContext,
  ORGANIZATION_DEFAULT_SORT,
  ORGANIZATION_NAME_COLUMN,
  ORGANIZATION_SORT_KEYS,
  organizationActions,
  organizationColumnLayout,
  organizationColumns,
  organizationSortValues,
} from "@/features/profile/organizations/definitions/organization-columns.definition"
import {
  useMyOrganizationsList,
  useOrganizationDelete,
  useOrganizationLeave,
} from "@/features/profile/organizations/hooks/use-my-organizations"
import type { MyOrganization } from "@/features/profile/organizations/model/types"
import { useColumnPreferences } from "@/hooks/data-table/use-column-preferences"
import {
  columnPreferenceProps,
  useDataTable,
} from "@/hooks/data-table/use-data-table"
import { useEditDialog } from "@/hooks/dialog/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { useSortQueryParam } from "@/hooks/url/use-sort-query-param"
import { sortRows } from "@/lib/data-table/sort-rows"
import { getIcon } from "@/lib/icons/registry"

const OrganizationIcon = getIcon("entities", "organization")
const AddIcon = getIcon("actions", "add")

const NO_ORGANIZATIONS: MyOrganization[] = []

function countLabel(count: number): string {
  if (count === 1) return "organización"
  return "organizaciones"
}

export function ProfileOrganizationsContent() {
  const list = useMyOrganizationsList()
  const deleteOrganization = useOrganizationDelete()
  const leaveOrganization = useOrganizationLeave()

  const editDialog = useEditDialog<MyOrganization>()
  const detailDialog = useTargetDialog<string>()
  const deleteDialog = useTargetConfirmDialog<MyOrganization>({
    title: "Eliminar organización",
    description: (organization) =>
      `Se elimina "${organization.name}" con sus miembros e invitaciones, y sus miembros dejan de leer los repositorios compartidos con ella. No se puede deshacer.`,
    confirmLabel: "Eliminar",
    onConfirm: (organization) =>
      deleteOrganization.mutateAsync({ id: organization.id }),
  })
  const leaveDialog = useTargetConfirmDialog<MyOrganization>({
    title: "Salir de la organización",
    description: (organization) =>
      `Dejarás de leer los repositorios compartidos con "${organization.name}", y los tuyos dejarán de estar compartidos con ella.`,
    confirmLabel: "Salir",
    onConfirm: (organization) =>
      leaveOrganization.mutateAsync({ id: organization.id }),
  })

  const { data: organizations = NO_ORGANIZATIONS } = list
  const rowContext: MyOrganizationsRowContext = {
    onOpen: (organization) => detailDialog.open(organization.id),
    onEdit: editDialog.openEdit,
    onDelete: deleteDialog.open,
    onLeave: leaveDialog.open,
  }
  const preferences = useColumnPreferences(
    "profile-organizations",
    organizationColumnLayout
  )
  const [sorting, setSorting] = useSortQueryParam(
    ORGANIZATION_SORT_KEYS,
    ORGANIZATION_DEFAULT_SORT
  )
  const rows = useMemo(
    () => sortRows(organizations, sorting, organizationSortValues),
    [organizations, sorting]
  )
  const table = useDataTable({
    data: rows,
    columns: organizationColumns,
    getRowId: (organization) => organization.id,
    sorting,
    onSortingChange: setSorting,
    ...columnPreferenceProps(preferences),
  })

  return (
    <>
      <ResourceOverview
        maxWidth="full"
        surface="profile-organizations"
        heroMeta={
          <HeroCount
            segments={[
              {
                count: organizations.length,
                label: countLabel(organizations.length),
              },
            ]}
          />
        }
        heroAction={
          <Button onClick={editDialog.openCreate}>
            <AddIcon className="size-4" />
            Nueva organización
          </Button>
        }
        heroChildren={
          <div className="space-y-6">
            <Text
              as="p"
              variant="compact"
              tone="muted"
              className="border-y py-3 leading-relaxed"
            >
              Los miembros de una organización leen los repositorios que sus
              miembros comparten con ella, desde la página de cada repositorio.
              Los propietarios y administradores invitan a otras personas, que
              aceptan la invitación aquí.
            </Text>
            <ReceivedInvitations />
          </div>
        }
        query={{
          data: list.data,
          isPending: list.isPending,
          isError: list.isError,
          refetch: list.refetch,
        }}
        loading="Cargando organizaciones..."
        error={{
          icon: <OrganizationIcon className="size-6" />,
          title: "No se pudieron cargar tus organizaciones",
          description:
            "Comprueba tu conexión; si el problema continúa, inténtalo de nuevo más tarde.",
        }}
        isEmpty={(data) => data.length === 0}
        empty={{
          icon: <OrganizationIcon className="size-6" />,
          title: "Aún no perteneces a ninguna",
          description:
            "Crea una organización e invita a otras personas para compartir con ellas tus repositorios.",
          action: (
            <Button onClick={editDialog.openCreate}>Nueva organización</Button>
          ),
        }}
      >
        {() => (
          <DataTableView
            table={table}
            label="Tus organizaciones"
            idPrefix="profile-organizations"
            onResetColumns={preferences.reset}
            renderControl={(organization, columnId) => {
              if (columnId === ORGANIZATION_NAME_COLUMN) {
                return (
                  <DataTableIdentityCell
                    primary={organization.name}
                    secondary={`/${organization.slug}`}
                    onOpen={() => detailDialog.open(organization.id)}
                    label={organization.name}
                  />
                )
              }
              return (
                <RowActions
                  actions={organizationActions}
                  item={organization}
                  context={rowContext}
                  accessibleLabel={organization.name}
                />
              )
            }}
          />
        )}
      </ResourceOverview>

      <OrganizationFormDialog
        organization={editDialog.editing}
        {...editDialog.dialogProps}
      />

      <OrganizationDetailSheet
        organizationId={detailDialog.target}
        onOpenChange={detailDialog.dialogProps.onOpenChange}
      />

      <ConfirmDialog {...deleteDialog.confirmDialogProps} />
      <ConfirmDialog {...leaveDialog.confirmDialogProps} />
    </>
  )
}
