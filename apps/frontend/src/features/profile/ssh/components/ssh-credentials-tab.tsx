import { DataTableIdentityCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table/data-table-view"
import { FilteredEmpty } from "@/components/shared/data-display/list/filtered-empty"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { StateCard } from "@/components/shared/feedback/state-card"
import { TableSection } from "@/features/profile/shared"
import {
  editActions,
  SSH_ACTIONS_COLUMN,
  SSH_NAME_COLUMN,
  type SshEditRowContext,
  sharedSshCredentialColumnLayout,
  sharedSshCredentialColumns,
  sharedSshCredentialSortValues,
  sshCredentialColumnLayout,
  sshCredentialColumns,
  sshCredentialSortValues,
} from "@/features/profile/ssh/definitions/ssh-columns.definition"
import type {
  SharedSshCredentialItem,
  SshCredentialItem,
} from "@/features/ssh/manage"
import { useLocalDataTable } from "@/hooks/data-table/use-data-table"
import { getIcon } from "@/lib/icons/registry"

const CredentialIcon = getIcon("entities", "sshCredential")
const OrganizationIcon = getIcon("entities", "organization")
const credentialActions = editActions<SshCredentialItem>()

const UNREADABLE = "No se puede descifrar: vuelve a guardarla"

/** What a credential row shows under its name: why it fails, or what it is for. */
function secondaryOf(credential: {
  description: string | null
  unreadable: boolean
}): string | null {
  if (credential.unreadable) return UNREADABLE
  return credential.description
}

function OwnCredentials({
  credentials,
  context,
  onClearSearch,
}: {
  credentials: SshCredentialItem[]
  context: SshEditRowContext<SshCredentialItem>
  onClearSearch: () => void
}) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-ssh-credentials",
    rows: credentials,
    columns: sshCredentialColumns,
    layout: sshCredentialColumnLayout,
    getRowId: (credential) => credential.id,
    sortValues: sshCredentialSortValues,
  })
  return (
    <DataTableView
      table={table}
      label="Tus credenciales SSH"
      idPrefix="profile-ssh-credentials"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      emptyMessage={
        <FilteredEmpty
          message="Ninguna credencial coincide con la búsqueda."
          onClear={onClearSearch}
          clearLabel="Borrar la búsqueda"
        />
      }
      rowState={(credential) => ({ muted: credential.unreadable })}
      renderControl={(credential, columnId) => {
        if (columnId === SSH_NAME_COLUMN) {
          return (
            <DataTableIdentityCell
              leading={
                <CredentialIcon
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground"
                />
              }
              primary={<span className="font-mono">{credential.name}</span>}
              secondary={secondaryOf(credential)}
              onOpen={() => context.onEdit(credential)}
              label={`Editar ${credential.name}`}
            />
          )
        }
        if (columnId !== SSH_ACTIONS_COLUMN) return null
        return (
          <RowActions
            actions={credentialActions}
            item={credential}
            context={context}
            accessibleLabel={credential.name}
          />
        )
      }}
    />
  )
}

function SharedCredentials({
  credentials,
}: {
  credentials: SharedSshCredentialItem[]
}) {
  const { table, preferences } = useLocalDataTable({
    tableId: "profile-ssh-shared-credentials",
    rows: credentials,
    columns: sharedSshCredentialColumns,
    layout: sharedSshCredentialColumnLayout,
    getRowId: (credential) => credential.reference,
    sortValues: sharedSshCredentialSortValues,
  })
  return (
    <DataTableView
      table={table}
      label="Credenciales compartidas contigo"
      idPrefix="profile-ssh-shared-credentials"
      onResetColumns={preferences.reset}
      scrollClassName="max-h-[70dvh]"
      renderControl={(credential) => (
        <DataTableIdentityCell
          leading={
            <OrganizationIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
          }
          primary={<span className="font-mono">{credential.reference}</span>}
          secondary={secondaryOf(credential)}
        />
      )}
    />
  )
}

/** The user's SSH credentials and, read-only, those shared with them. */
export function SshCredentialsTab({
  credentials,
  shared,
  total,
  context,
  onClearSearch,
}: {
  /** The user's credentials that match the search. */
  credentials: SshCredentialItem[]
  shared: SharedSshCredentialItem[]
  /** How many the user has, searched or not. */
  total: number
  onClearSearch: () => void
  context: SshEditRowContext<SshCredentialItem>
}) {
  return (
    <div className="flex flex-col gap-8">
      {total === 0 && (
        <StateCard
          icon={<CredentialIcon className="size-6" />}
          title="Aún no tienes credenciales"
          description="Solo se crean aquí: tu IA nunca ve una contraseña ni una clave."
        />
      )}
      {total > 0 && (
        <OwnCredentials
          credentials={credentials}
          context={context}
          onClearSearch={onClearSearch}
        />
      )}
      {shared.length > 0 && (
        <TableSection
          title="Compartidas contigo"
          count={shared.length}
          description="Credenciales de otros miembros de tus organizaciones. Puedes elegirlas para tus servidores sin verlas; solo su propietario las edita."
        >
          <SharedCredentials credentials={shared} />
        </TableSection>
      )}
    </div>
  )
}
