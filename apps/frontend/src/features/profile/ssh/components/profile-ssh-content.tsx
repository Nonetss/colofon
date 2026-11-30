import { useMemo, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { HeroCount, PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SshCredentialsTab } from "@/features/profile/ssh/components/ssh-credentials-tab"
import { SshGroupsTab } from "@/features/profile/ssh/components/ssh-groups-tab"
import { SshServersTab } from "@/features/profile/ssh/components/ssh-servers-tab"
import {
  credentialRowTexts,
  groupTexts,
  serverTexts,
  sharedCredentialTexts,
  sharedServerTexts,
} from "@/features/profile/ssh/model/ssh-search"
import { withOrganizations } from "@/features/profile/ssh/model/ssh-sharing"
import {
  type SharedSshCredentialItem,
  type SharedSshServerItem,
  SshCredentialFormDialog,
  type SshCredentialItem,
  SshGroupFormDialog,
  type SshGroupItem,
  SshServerFormDialog,
  type SshServerItem,
  SshServerUsageSheet,
  useSshCredentialDelete,
  useSshCredentialsList,
  useSshGroupDelete,
  useSshGroupsList,
  useSshServerDelete,
  useSshServersList,
} from "@/features/ssh/manage"
import { useEditDialog } from "@/hooks/dialog/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { useSearchRows } from "@/hooks/search/use-search-rows"
import { useTextQueryParam } from "@/hooks/url/use-query-param"
import { getIcon } from "@/lib/icons/registry"

const AddIcon = getIcon("actions", "add")

// Stable empty lists while a query loads, so the tables' rows keep their
// identity between renders.
const NO_SERVERS: SshServerItem[] = []
const NO_SHARED_SERVERS: SharedSshServerItem[] = []
const NO_GROUPS: SshGroupItem[] = []
const NO_CREDENTIALS: SshCredentialItem[] = []
const NO_SHARED_CREDENTIALS: SharedSshCredentialItem[] = []

function ownServersOf(data: { servers: SshServerItem[] } | undefined) {
  if (data === undefined) return NO_SERVERS
  return data.servers
}

function sharedServersOf(data: { shared: SharedSshServerItem[] } | undefined) {
  if (data === undefined) return NO_SHARED_SERVERS
  return data.shared
}

function groupsOf(data: { groups: SshGroupItem[] } | undefined) {
  if (data === undefined) return NO_GROUPS
  return data.groups
}

function ownCredentialsOf(
  data: { credentials: SshCredentialItem[] } | undefined
) {
  if (data === undefined) return NO_CREDENTIALS
  return data.credentials
}

function sharedCredentialsOf(
  data: { shared: SharedSshCredentialItem[] } | undefined
) {
  if (data === undefined) return NO_SHARED_CREDENTIALS
  return data.shared
}

const TABS = [
  { value: "servers", label: "Servidores", add: "Nuevo servidor" },
  { value: "groups", label: "Grupos", add: "Nuevo grupo" },
  { value: "credentials", label: "Credenciales", add: "Nueva credencial" },
] as const

type Tab = (typeof TABS)[number]["value"]

function countLabel(count: number, one: string, many: string): string {
  if (count === 1) return one
  return many
}

function tabCounts(
  query: string,
  totals: Record<Tab, number | undefined>,
  matches: Record<Tab, number>
): Record<Tab, number | undefined> {
  if (query.trim() === "") return totals
  return matches
}

/** The count a tab's trigger shows, or nothing before its list loads. */
function TabCount({ count }: { count: number | undefined }) {
  if (count === undefined || count === 0) return null
  return (
    <Text
      variant="data"
      tone="muted"
      className="rounded-sm bg-muted px-1.5 tabular-nums"
    >
      {count}
    </Text>
  )
}

function isTab(value: unknown): value is Tab {
  return TABS.some((tab) => tab.value === value)
}

function addLabel(tab: Tab): string {
  const found = TABS.find((each) => each.value === tab)
  if (found === undefined) return "Nuevo"
  return found.add
}

/**
 * The user's SSH on their profile: the servers an AI connected to the MCP
 * runs commands on, the groups that share them with organizations, and the
 * credentials they log in with, which only this page creates.
 */
export function ProfileSshContent() {
  const [tab, setTab] = useState<Tab>("servers")
  const servers = useSshServersList()
  const groups = useSshGroupsList()
  const credentials = useSshCredentialsList()
  const enabled = servers.data?.enabled === true
  const serverCount = servers.data?.servers.length ?? 0

  const [query, setQuery] = useTextQueryParam("q", "")
  const clearSearch = () => setQuery("")
  const allServers = ownServersOf(servers.data)
  const allSharedServers = sharedServersOf(servers.data)
  const allGroups = groupsOf(groups.data)
  const allCredentials = ownCredentialsOf(credentials.data)
  const allSharedCredentials = sharedCredentialsOf(credentials.data)
  const serverRows = useMemo(
    () => withOrganizations(allServers, allGroups),
    [allServers, allGroups]
  )
  const shownServers = useSearchRows(serverRows, query, serverTexts)
  const shownSharedServers = useSearchRows(
    allSharedServers,
    query,
    sharedServerTexts
  )
  const shownGroups = useSearchRows(allGroups, query, groupTexts)
  const shownCredentials = useSearchRows(
    allCredentials,
    query,
    credentialRowTexts
  )
  const shownSharedCredentials = useSearchRows(
    allSharedCredentials,
    query,
    sharedCredentialTexts
  )
  const searchable =
    allServers.length +
      allSharedServers.length +
      allGroups.length +
      allCredentials.length +
      allSharedCredentials.length >
    0
  // While searching, each tab counts its matches, the shared ones included,
  // so it says where they are.
  const counts = tabCounts(
    query,
    {
      servers: servers.data?.servers.length,
      groups: groups.data?.groups.length,
      credentials: credentials.data?.credentials.length,
    },
    {
      servers: shownServers.length + shownSharedServers.length,
      groups: shownGroups.length,
      credentials: shownCredentials.length + shownSharedCredentials.length,
    }
  )

  const deleteServer = useSshServerDelete()
  const deleteGroup = useSshGroupDelete()
  const deleteCredential = useSshCredentialDelete()
  const serverDialog = useEditDialog<SshServerItem>()
  const groupDialog = useEditDialog<SshGroupItem>()
  const credentialDialog = useEditDialog<SshCredentialItem>()
  const usageSheet = useTargetDialog<SshServerItem>()

  const confirmServer = useTargetConfirmDialog<SshServerItem>({
    title: "Eliminar servidor",
    description: (server) =>
      `Esta acción no se puede deshacer. "${server.name}" sale de sus grupos y los agentes dejan de poder usarlo; su registro de uso se conserva.`,
    confirmLabel: "Eliminar",
    onConfirm: (server) => deleteServer.mutateAsync({ id: server.id }),
  })
  const confirmGroup = useTargetConfirmDialog<SshGroupItem>({
    title: "Eliminar grupo",
    description: (group) =>
      `Las organizaciones con las que compartes "${group.name}" dejan de usar sus servidores. Los servidores se conservan.`,
    confirmLabel: "Eliminar",
    onConfirm: (group) => deleteGroup.mutateAsync({ id: group.id }),
  })
  const confirmCredential = useTargetConfirmDialog<SshCredentialItem>({
    title: "Eliminar credencial",
    description: (credential) =>
      `Esta acción no se puede deshacer. Los servidores de otros que entren con "${credential.name}" se quedarán sin credencial.`,
    confirmLabel: "Eliminar",
    onConfirm: (credential) =>
      deleteCredential.mutateAsync({ id: credential.id }),
  })

  const openCreate = () => {
    if (tab === "servers") serverDialog.openCreate()
    if (tab === "groups") groupDialog.openCreate()
    if (tab === "credentials") credentialDialog.openCreate()
  }

  const toCredentials = () => {
    setTab("credentials")
    credentialDialog.openCreate()
  }

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero
          surface="profile-ssh"
          meta={
            <HeroCount
              segments={[
                {
                  count: serverCount,
                  label: countLabel(serverCount, "servidor", "servidores"),
                },
              ]}
            />
          }
          action={
            enabled && (
              <Button variant="outline" onClick={openCreate}>
                <AddIcon className="size-4" />
                {addLabel(tab)}
              </Button>
            )
          }
        />

        <QueryState
          query={servers}
          loading="Cargando tus servidores..."
          error={{ title: "No se pudieron cargar tus servidores." }}
        >
          {(serverList) => {
            if (!serverList.enabled) {
              return (
                <StateCard title="SSH no está configurado en este servidor (falta SECRETS_ENCRYPTION_KEY)." />
              )
            }
            return (
              <Tabs
                value={tab}
                onValueChange={(next) => {
                  if (isTab(next)) setTab(next)
                }}
              >
                <TabsList variant="line" className="w-full justify-start">
                  {TABS.map((each) => (
                    <TabsTrigger
                      key={each.value}
                      value={each.value}
                      className="flex-none"
                    >
                      {each.label}
                      <TabCount count={counts[each.value]} />
                    </TabsTrigger>
                  ))}
                </TabsList>
                {searchable && (
                  <SearchInput
                    label="Buscar en SSH"
                    placeholder="Buscar por nombre, host, usuario o grupo"
                    value={query}
                    onValueChange={setQuery}
                    className="mt-4 max-w-sm"
                  />
                )}
                <TabsContent value="servers" className="pt-4">
                  <SshServersTab
                    servers={shownServers}
                    shared={shownSharedServers}
                    total={allServers.length}
                    onClearSearch={clearSearch}
                    context={{
                      onUsage: usageSheet.open,
                      onEdit: serverDialog.openEdit,
                      onDelete: confirmServer.open,
                    }}
                  />
                </TabsContent>
                <TabsContent value="groups" className="pt-4">
                  <SshGroupsTab
                    groups={shownGroups}
                    total={allGroups.length}
                    onClearSearch={clearSearch}
                    context={{
                      onEdit: groupDialog.openEdit,
                      onDelete: confirmGroup.open,
                    }}
                  />
                </TabsContent>
                <TabsContent value="credentials" className="pt-4">
                  <SshCredentialsTab
                    credentials={shownCredentials}
                    shared={shownSharedCredentials}
                    total={allCredentials.length}
                    onClearSearch={clearSearch}
                    context={{
                      onEdit: credentialDialog.openEdit,
                      onDelete: confirmCredential.open,
                    }}
                  />
                </TabsContent>
              </Tabs>
            )
          }}
        </QueryState>

        <SshServerFormDialog
          {...serverDialog.dialogProps}
          server={serverDialog.editing}
          onCreateCredential={toCredentials}
        />
        <SshGroupFormDialog
          {...groupDialog.dialogProps}
          group={groupDialog.editing}
        />
        <SshCredentialFormDialog
          {...credentialDialog.dialogProps}
          credential={credentialDialog.editing}
        />
        <SshServerUsageSheet
          {...usageSheet.dialogProps}
          server={usageSheet.target}
        />
        <ConfirmDialog {...confirmServer.confirmDialogProps} />
        <ConfirmDialog {...confirmGroup.confirmDialogProps} />
        <ConfirmDialog {...confirmCredential.confirmDialogProps} />
      </div>
    </PageShell>
  )
}
