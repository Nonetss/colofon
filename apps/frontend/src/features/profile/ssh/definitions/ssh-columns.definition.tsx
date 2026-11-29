import { createColumnHelper, type RowData } from "@tanstack/react-table"
import { Text } from "@/components/shared/brand/typography"
import { DataTableStatusCell } from "@/components/shared/data-display/data-table/data-table-cell-content"
import type { RowActionDescriptor } from "@/components/shared/data-display/row-actions/row-action-items"
import { NameChips } from "@/features/profile/shared"
import {
  connectionLabel,
  kindLabel,
  lastUseLabel,
  STATUS_ORDER,
  serverStatus,
} from "@/features/profile/ssh/model/ssh-labels"
import type { SshServerRow } from "@/features/profile/ssh/model/ssh-sharing"
import type {
  SharedSshCredentialItem,
  SharedSshServerItem,
  SshCredentialItem,
  SshGroupItem,
  SshServerItem,
} from "@/features/ssh/manage"
import {
  columnLayoutOf,
  type DataTableFeatures,
} from "@/hooks/data-table/use-data-table"
import type { SortValue } from "@/lib/data-table/sort-rows"
import { iconRef } from "@/lib/icons/registry"

// The five tables of `/me/ssh`: the user's servers, groups and credentials,
// and, read-only, the servers and credentials shared with them. The
// identifying column and the actions are rendered by the page, which owns
// the dialogs they open.

/** The identifying column of every SSH table. */
export const SSH_NAME_COLUMN = "name"
/** The row actions column of the user's own tables. */
export const SSH_ACTIONS_COLUMN = "actions"

const SERVER_ICON = iconRef("entities", "sshServer")
const ORGANIZATION_ICON = iconRef("entities", "organization")
const GROUP_ICON = iconRef("entities", "sshGroup")
const CREDENTIAL_ICON = iconRef("entities", "sshCredential")

function actionsColumn<TRow extends RowData>() {
  return createColumnHelper<DataTableFeatures, TRow>().display({
    id: SSH_ACTIONS_COLUMN,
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

function Mono({ children }: { children: string }) {
  return (
    <Text variant="data" className="block truncate" title={children}>
      {children}
    </Text>
  )
}

function Muted({ children }: { children: string }) {
  return (
    <Text tone="muted" className="tabular-nums">
      {children}
    </Text>
  )
}

const server = createColumnHelper<DataTableFeatures, SshServerRow>()

function usernameOf(row: SshServerRow): string | null {
  if (row.credential === null) return null
  return row.credential.username
}

function credentialNames(row: SshServerRow): string[] {
  if (row.credential === null) return []
  return [row.credential.reference]
}

export const sshServerColumns = server.columns([
  server.accessor((row) => row.name, {
    id: SSH_NAME_COLUMN,
    header: "Servidor",
    size: 200,
    minSize: 140,
    enableSorting: true,
    meta: nameColumnMeta("Servidor"),
  }),
  server.accessor((row) => STATUS_ORDER[row.status], {
    id: "status",
    header: "Estado",
    size: 190,
    enableSorting: true,
    meta: { label: "Estado", reorderable: true, compact: "status" },
    cell: (info) => (
      <DataTableStatusCell status={serverStatus(info.row.original.status)} />
    ),
  }),
  server.accessor(
    (row) => connectionLabel(usernameOf(row), row.host, row.port),
    {
      id: "connection",
      header: "Conexión",
      size: 320,
      minSize: 180,
      enableSorting: true,
      meta: { label: "Conexión", reorderable: true },
      cell: (info) => <Mono>{info.getValue()}</Mono>,
    }
  ),
  server.accessor((row) => credentialNames(row).join(", "), {
    id: "credential",
    header: "Credencial",
    size: 170,
    enableSorting: true,
    meta: { label: "Credencial", reorderable: true },
    cell: (info) => (
      <NameChips
        names={credentialNames(info.row.original)}
        icon={CREDENTIAL_ICON}
      />
    ),
  }),
  server.accessor((row) => row.groups.length, {
    id: "groups",
    header: "Grupos",
    size: 220,
    enableSorting: true,
    meta: { label: "Grupos", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.groups.map((group) => group.name)}
        icon={GROUP_ICON}
      />
    ),
  }),
  server.accessor((row) => row.organizations.length, {
    id: "organizations",
    header: "Compartido con",
    size: 200,
    enableSorting: true,
    meta: { label: "Compartido con", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.organizations.map((each) => each.name)}
        icon={ORGANIZATION_ICON}
      />
    ),
  }),
  server.accessor((row) => row.lastUsedAt, {
    id: "lastUsedAt",
    header: "Último uso",
    size: 130,
    enableSorting: true,
    meta: { label: "Último uso", reorderable: true },
    cell: (info) => <Muted>{lastUseLabel(info.row.original.lastUsedAt)}</Muted>,
  }),
  actionsColumn<SshServerRow>(),
])

export const sshServerColumnLayout = columnLayoutOf(sshServerColumns)

export const sshServerSortValues: Partial<
  Record<string, SortValue<SshServerRow>>
> = {
  name: (row) => row.name,
  status: (row) => STATUS_ORDER[row.status],
  connection: (row) => connectionLabel(usernameOf(row), row.host, row.port),
  credential: (row) => credentialNames(row).join(", "),
  groups: (row) => row.groups.length,
  organizations: (row) => row.organizations.length,
  lastUsedAt: (row) => row.lastUsedAt,
}

export interface SshServerRowContext {
  onUsage: (server: SshServerItem) => void
  onEdit: (server: SshServerItem) => void
  onDelete: (server: SshServerItem) => void
}

export const sshServerActions: RowActionDescriptor<
  SshServerRow,
  SshServerRowContext
>[] = [
  {
    key: "usage",
    label: "Ver uso",
    icon: iconRef("actions", "history"),
    onSelect: (row, ctx) => ctx.onUsage(row),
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

const shared = createColumnHelper<DataTableFeatures, SharedSshServerItem>()

export const sharedSshServerColumns = shared.columns([
  shared.accessor((row) => row.address, {
    id: SSH_NAME_COLUMN,
    header: "Servidor",
    size: 260,
    minSize: 160,
    enableSorting: true,
    meta: nameColumnMeta("Servidor"),
  }),
  shared.accessor((row) => STATUS_ORDER[row.status], {
    id: "status",
    header: "Estado",
    size: 190,
    enableSorting: true,
    meta: { label: "Estado", reorderable: true, compact: "status" },
    cell: (info) => (
      <DataTableStatusCell status={serverStatus(info.row.original.status)} />
    ),
  }),
  shared.accessor((row) => connectionLabel(row.username, row.host, row.port), {
    id: "connection",
    header: "Conexión",
    size: 320,
    minSize: 180,
    enableSorting: true,
    meta: { label: "Conexión", reorderable: true },
    cell: (info) => <Mono>{info.getValue()}</Mono>,
  }),
  shared.accessor((row) => row.organization.name, {
    id: "organization",
    header: "Organización",
    size: 180,
    enableSorting: true,
    meta: { label: "Organización", reorderable: true },
    cell: (info) => (
      <NameChips
        names={[info.row.original.organization.name]}
        icon={ORGANIZATION_ICON}
      />
    ),
  }),
  shared.accessor((row) => row.ownerName, {
    id: "owner",
    header: "Propietario",
    size: 150,
    enableSorting: true,
    meta: { label: "Propietario", reorderable: true },
  }),
])

export const sharedSshServerColumnLayout = columnLayoutOf(
  sharedSshServerColumns
)

export const sharedSshServerSortValues: Partial<
  Record<string, SortValue<SharedSshServerItem>>
> = {
  name: (row) => row.address,
  status: (row) => STATUS_ORDER[row.status],
  connection: (row) => connectionLabel(row.username, row.host, row.port),
  organization: (row) => row.organization.name,
  owner: (row) => row.ownerName,
}

const group = createColumnHelper<DataTableFeatures, SshGroupItem>()

export const sshGroupColumns = group.columns([
  group.accessor((row) => row.name, {
    id: SSH_NAME_COLUMN,
    header: "Grupo",
    size: 200,
    minSize: 140,
    enableSorting: true,
    meta: nameColumnMeta("Grupo"),
  }),
  group.accessor((row) => row.servers.length, {
    id: "servers",
    header: "Servidores",
    size: 360,
    minSize: 180,
    enableSorting: true,
    meta: { label: "Servidores", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.servers.map((each) => each.name)}
        icon={SERVER_ICON}
      />
    ),
  }),
  group.accessor((row) => row.organizations.length, {
    id: "organizations",
    header: "Compartido con",
    size: 240,
    enableSorting: true,
    meta: { label: "Compartido con", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.organizations.map((each) => each.name)}
        icon={ORGANIZATION_ICON}
      />
    ),
  }),
  actionsColumn<SshGroupItem>(),
])

export const sshGroupColumnLayout = columnLayoutOf(sshGroupColumns)

export const sshGroupSortValues: Partial<
  Record<string, SortValue<SshGroupItem>>
> = {
  name: (row) => row.name,
  servers: (row) => row.servers.length,
  organizations: (row) => row.organizations.length,
}

export interface SshEditRowContext<TRow> {
  onEdit: (row: TRow) => void
  onDelete: (row: TRow) => void
}

/** Edit and delete, for the groups and credentials tables. */
export function editActions<TRow>(): RowActionDescriptor<
  TRow,
  SshEditRowContext<TRow>
>[] {
  return [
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
}

const credential = createColumnHelper<DataTableFeatures, SshCredentialItem>()

export const sshCredentialColumns = credential.columns([
  credential.accessor((row) => row.name, {
    id: SSH_NAME_COLUMN,
    header: "Credencial",
    size: 200,
    minSize: 140,
    enableSorting: true,
    meta: nameColumnMeta("Credencial"),
  }),
  credential.accessor((row) => row.username, {
    id: "username",
    header: "Usuario",
    size: 140,
    enableSorting: true,
    meta: { label: "Usuario", reorderable: true },
    cell: (info) => <Mono>{info.getValue()}</Mono>,
  }),
  credential.accessor((row) => kindLabel(row), {
    id: "kind",
    header: "Tipo",
    size: 150,
    enableSorting: true,
    meta: { label: "Tipo", reorderable: true },
  }),
  credential.accessor((row) => row.servers.length, {
    id: "servers",
    header: "La usan",
    size: 280,
    enableSorting: true,
    meta: { label: "La usan", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.servers.map((each) => each.name)}
        icon={SERVER_ICON}
      />
    ),
  }),
  credential.accessor((row) => row.organizations.length, {
    id: "organizations",
    header: "Compartida con",
    size: 200,
    enableSorting: true,
    meta: { label: "Compartida con", reorderable: true },
    cell: (info) => (
      <NameChips
        names={info.row.original.organizations.map((each) => each.name)}
        icon={ORGANIZATION_ICON}
      />
    ),
  }),
  actionsColumn<SshCredentialItem>(),
])

export const sshCredentialColumnLayout = columnLayoutOf(sshCredentialColumns)

export const sshCredentialSortValues: Partial<
  Record<string, SortValue<SshCredentialItem>>
> = {
  name: (row) => row.name,
  username: (row) => row.username,
  kind: (row) => kindLabel(row),
  servers: (row) => row.servers.length,
  organizations: (row) => row.organizations.length,
}

const sharedCredential = createColumnHelper<
  DataTableFeatures,
  SharedSshCredentialItem
>()

export const sharedSshCredentialColumns = sharedCredential.columns([
  sharedCredential.accessor((row) => row.reference, {
    id: SSH_NAME_COLUMN,
    header: "Credencial",
    size: 240,
    minSize: 160,
    enableSorting: true,
    meta: nameColumnMeta("Credencial"),
  }),
  sharedCredential.accessor((row) => row.username, {
    id: "username",
    header: "Usuario",
    size: 140,
    enableSorting: true,
    meta: { label: "Usuario", reorderable: true },
    cell: (info) => <Mono>{info.getValue()}</Mono>,
  }),
  sharedCredential.accessor((row) => kindLabel(row), {
    id: "kind",
    header: "Tipo",
    size: 150,
    enableSorting: true,
    meta: { label: "Tipo", reorderable: true },
  }),
  sharedCredential.accessor((row) => row.organization.name, {
    id: "organization",
    header: "Organización",
    size: 180,
    enableSorting: true,
    meta: { label: "Organización", reorderable: true },
    cell: (info) => (
      <NameChips
        names={[info.row.original.organization.name]}
        icon={ORGANIZATION_ICON}
      />
    ),
  }),
  sharedCredential.accessor((row) => row.ownerName, {
    id: "owner",
    header: "Propietario",
    size: 150,
    enableSorting: true,
    meta: { label: "Propietario", reorderable: true },
  }),
])

export const sharedSshCredentialColumnLayout = columnLayoutOf(
  sharedSshCredentialColumns
)

export const sharedSshCredentialSortValues: Partial<
  Record<string, SortValue<SharedSshCredentialItem>>
> = {
  name: (row) => row.reference,
  username: (row) => row.username,
  kind: (row) => kindLabel(row),
  organization: (row) => row.organization.name,
  owner: (row) => row.ownerName,
}
