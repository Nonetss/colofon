import { useState } from "react"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { SshCredentialsTab } from "@/features/profile/ssh/components/ssh-credentials-tab"
import { SshGroupsTab } from "@/features/profile/ssh/components/ssh-groups-tab"
import { SshServersTab } from "@/features/profile/ssh/components/ssh-servers-tab"
import {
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

const TABS = [
  { value: "servers", label: "Servidores", add: "Nuevo servidor" },
  { value: "groups", label: "Grupos", add: "Nuevo grupo" },
  { value: "credentials", label: "Credenciales", add: "Nueva credencial" },
] as const

type Tab = (typeof TABS)[number]["value"]

function isTab(value: unknown): value is Tab {
  return TABS.some((tab) => tab.value === value)
}

function addLabel(tab: Tab): string {
  const found = TABS.find((each) => each.value === tab)
  if (found === undefined) return "Nuevo"
  return found.add
}

/** The id being deleted by `mutation`, or `null` when none is. */
function deletingIdOf(mutation: {
  isPending: boolean
  variables: { id: string } | undefined
}): string | null {
  if (!mutation.isPending || mutation.variables === undefined) return null
  return mutation.variables.id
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
                    </TabsTrigger>
                  ))}
                </TabsList>
                <TabsContent value="servers" className="pt-4">
                  <SshServersTab
                    servers={serverList.servers}
                    shared={serverList.shared}
                    onUsage={usageSheet.open}
                    onEdit={serverDialog.openEdit}
                    onDelete={confirmServer.open}
                    deletingId={deletingIdOf(deleteServer)}
                  />
                </TabsContent>
                <TabsContent value="groups" className="pt-4">
                  <SshGroupsTab
                    groups={groups.data?.groups ?? []}
                    onEdit={groupDialog.openEdit}
                    onDelete={confirmGroup.open}
                    deletingId={deletingIdOf(deleteGroup)}
                  />
                </TabsContent>
                <TabsContent value="credentials" className="pt-4">
                  <SshCredentialsTab
                    credentials={credentials.data?.credentials ?? []}
                    shared={credentials.data?.shared ?? []}
                    onEdit={credentialDialog.openEdit}
                    onDelete={confirmCredential.open}
                    deletingId={deletingIdOf(deleteCredential)}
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
