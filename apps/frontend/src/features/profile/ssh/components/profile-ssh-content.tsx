import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { HeroCount, PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SshCredentialsTab } from "@/features/profile/ssh/components/ssh-credentials-tab"
import { SshGroupsTab } from "@/features/profile/ssh/components/ssh-groups-tab"
import { SshServersTab } from "@/features/profile/ssh/components/ssh-servers-tab"
import {
  type SharedSshCredentialItem,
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
import { useEditDialog } from "@/hooks/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/use-target-dialog"
import { getIcon } from "@/lib/icon-registry"

const AddIcon = getIcon("actions", "add")

// Stable empty lists while a query loads, so the tables' rows keep their
// identity between renders.
const NO_GROUPS: SshGroupItem[] = []
const NO_CREDENTIALS: SshCredentialItem[] = []
const NO_SHARED_CREDENTIALS: SharedSshCredentialItem[] = []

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
  const counts: Record<Tab, number | undefined> = {
    servers: servers.data?.servers.length,
    groups: groups.data?.groups.length,
    credentials: credentials.data?.credentials.length,
  }
  const serverCount = servers.data?.servers.length ?? 0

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
    <PageShell>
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
                <TabsContent value="servers" className="pt-4">
                  <SshServersTab
                    servers={serverList.servers}
                    shared={serverList.shared}
                    context={{
                      onUsage: usageSheet.open,
                      onEdit: serverDialog.openEdit,
                      onDelete: confirmServer.open,
                    }}
                  />
                </TabsContent>
                <TabsContent value="groups" className="pt-4">
                  <SshGroupsTab
                    groups={groupsOf(groups.data)}
                    context={{
                      onEdit: groupDialog.openEdit,
                      onDelete: confirmGroup.open,
                    }}
                  />
                </TabsContent>
                <TabsContent value="credentials" className="pt-4">
                  <SshCredentialsTab
                    credentials={ownCredentialsOf(credentials.data)}
                    shared={sharedCredentialsOf(credentials.data)}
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
