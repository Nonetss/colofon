import { DataTableIdentityCell } from "@/components/shared/data-display/data-table-cell-content"
import { DataTableView } from "@/components/shared/data-display/data-table-view"
import { RowActions } from "@/components/shared/data-display/row-action-items"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SshTableSection } from "@/features/profile/ssh/components/ssh-table-section"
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
import { useLocalDataTable } from "@/hooks/use-data-table"
import { getIcon } from "@/lib/icon-registry"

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
}: {
  credentials: SshCredentialItem[]
  context: SshEditRowContext<SshCredentialItem>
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
  context,
}: {
  credentials: SshCredentialItem[]
  shared: SharedSshCredentialItem[]
  context: SshEditRowContext<SshCredentialItem>
}) {
  return (
    <div className="flex flex-col gap-8">
      {credentials.length === 0 && (
        <StateCard
          icon={<CredentialIcon className="size-6" />}
          title="Aún no tienes credenciales"
          description="Solo se crean aquí: tu IA nunca ve una contraseña ni una clave."
        />
      )}
      {credentials.length > 0 && (
        <OwnCredentials credentials={credentials} context={context} />
      )}
      {shared.length > 0 && (
        <SshTableSection
          title="Compartidas contigo"
          count={shared.length}
          description="Credenciales de otros miembros de tus organizaciones. Puedes elegirlas para tus servidores sin verlas; solo su propietario las edita."
        >
          <SharedCredentials credentials={shared} />
        </SshTableSection>
      )}
    </div>
  )
}
