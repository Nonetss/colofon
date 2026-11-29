import { DataTableIdentityCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table/data-table-view"
import { FilteredEmpty } from "@/components/shared/data-display/list/filtered-empty"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { StateCard } from "@/components/shared/feedback/state-card"
import {
  editActions,
  SSH_ACTIONS_COLUMN,
  SSH_NAME_COLUMN,
  type SshEditRowContext,
  sshGroupColumnLayout,
  sshGroupColumns,
  sshGroupSortValues,
} from "@/features/profile/ssh/definitions/ssh-columns.definition"
import type { SshGroupItem } from "@/features/ssh/manage"
import { useLocalDataTable } from "@/hooks/data-table/use-data-table"
import { getIcon } from "@/lib/icons/registry"

const GroupIcon = getIcon("entities", "sshGroup")
const groupActions = editActions<SshGroupItem>()

/** The user's server groups: what they share with their organizations. */
export function SshGroupsTab({
  groups,
  total,
  context,
  onClearSearch,
}: {
  /** The groups that match the search. */
  groups: SshGroupItem[]
  /** How many the user has, searched or not. */
  total: number
  onClearSearch: () => void
  context: SshEditRowContext<SshGroupItem>
}) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-ssh-groups",
    rows: groups,
    columns: sshGroupColumns,
    layout: sshGroupColumnLayout,
    getRowId: (group) => group.id,
    sortValues: sshGroupSortValues,
  })

  if (total === 0) {
    return (
      <StateCard
        icon={<GroupIcon className="size-6" />}
        title="Aún no tienes grupos"
        description="Un grupo reúne servidores tuyos para compartirlos con una organización: sus agentes usan todos sus servidores, también los que añadas después."
      />
    )
  }
  return (
    <DataTableView
      table={table}
      label="Tus grupos de servidores"
      idPrefix="profile-ssh-groups"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      emptyMessage={
        <FilteredEmpty
          message="Ningún grupo coincide con la búsqueda."
          onClear={onClearSearch}
          clearLabel="Borrar la búsqueda"
        />
      }
      renderControl={(group, columnId) => {
        if (columnId === SSH_NAME_COLUMN) {
          return (
            <DataTableIdentityCell
              leading={
                <GroupIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              }
              primary={<span className="font-mono">{group.name}</span>}
              secondary={group.description}
              onOpen={() => context.onEdit(group)}
              label={`Editar ${group.name}`}
            />
          )
        }
        if (columnId !== SSH_ACTIONS_COLUMN) return null
        return (
          <RowActions
            actions={groupActions}
            item={group}
            context={context}
            accessibleLabel={group.name}
          />
        )
      }}
    />
  )
}
