import { DataTableIdentityCell } from "@/components/shared/data-display/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table-view"
import { RowActions } from "@/components/shared/data-display/row-action-items"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SshTableSection } from "@/features/profile/ssh/components/ssh-table-section"
import {
  SSH_ACTIONS_COLUMN,
  SSH_NAME_COLUMN,
  type SshServerRowContext,
  sharedSshServerColumnLayout,
  sharedSshServerColumns,
  sharedSshServerSortValues,
  sshServerActions,
  sshServerColumnLayout,
  sshServerColumns,
  sshServerSortValues,
} from "@/features/profile/ssh/definitions/ssh-columns.definition"
import type { SharedSshServerItem, SshServerItem } from "@/features/ssh/manage"
import { useLocalDataTable } from "@/hooks/use-data-table"
import { getIcon } from "@/lib/icon-registry"

const ServerIcon = getIcon("entities", "sshServer")
const OrganizationIcon = getIcon("entities", "organization")

function ownTable(servers: SshServerItem[]) {
  return {
    tableId: "profile-ssh-servers",
    rows: servers,
    columns: sshServerColumns,
    layout: sshServerColumnLayout,
    getRowId: (server: SshServerItem) => server.id,
    sortValues: sshServerSortValues,
  }
}

function OwnServers({
  servers,
  context,
}: {
  servers: SshServerItem[]
  context: SshServerRowContext
}) {
  const { table, preferences } = useLocalDataTable(ownTable(servers))
  return (
    <DataTableView
      table={table}
      label="Tus servidores SSH"
      idPrefix="profile-ssh-servers"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      renderControl={(server, columnId) => {
        if (columnId === SSH_NAME_COLUMN) {
          return (
            <DataTableIdentityCell
              leading={
                <ServerIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              }
              primary={<span className="font-mono">{server.name}</span>}
              secondary={server.description}
              onOpen={() => context.onEdit(server)}
              label={`Editar ${server.name}`}
            />
          )
        }
        if (columnId !== SSH_ACTIONS_COLUMN) return null
        return (
          <RowActions
            actions={sshServerActions}
            item={server}
            context={context}
            accessibleLabel={server.name}
          />
        )
      }}
    />
  )
}

function SharedServers({ servers }: { servers: SharedSshServerItem[] }) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-ssh-shared-servers",
    rows: servers,
    columns: sharedSshServerColumns,
    layout: sharedSshServerColumnLayout,
    getRowId: (server) => server.address,
    sortValues: sharedSshServerSortValues,
  })
  return (
    <DataTableView
      table={table}
      label="Servidores compartidos contigo"
      idPrefix="profile-ssh-shared-servers"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      renderControl={(server) => (
        <DataTableIdentityCell
          leading={
            <OrganizationIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
          }
          primary={<span className="font-mono">{server.address}</span>}
          secondary={`Grupo ${server.group.name}`}
        />
      )}
    />
  )
}

/** The user's SSH servers and, read-only, those of groups shared with them. */
export function SshServersTab({
  servers,
  shared,
  context,
}: {
  servers: SshServerItem[]
  shared: SharedSshServerItem[]
  context: SshServerRowContext
}) {
  return (
    <div className="flex flex-col gap-8">
      {servers.length === 0 && (
        <StateCard
          icon={<ServerIcon className="size-6" />}
          title="Aún no tienes servidores"
          description="Crea una credencial y después el servidor, o pídeselo a tu IA con ssh_save_server."
        />
      )}
      {servers.length > 0 && <OwnServers servers={servers} context={context} />}
      {shared.length > 0 && (
        <SshTableSection
          title="Compartidos contigo"
          count={shared.length}
          description="Servidores de los grupos que te comparten tus organizaciones. Tu IA los llama por su dirección completa; solo su propietario los edita."
        >
          <SharedServers servers={shared} />
        </SshTableSection>
      )}
    </div>
  )
}
