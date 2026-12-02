import { useMemo, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SoftCardList } from "@/components/shared/data-display/list/soft-card-list"
import { Hint } from "@/components/shared/feedback/hint"
import { QueryState } from "@/components/shared/feedback/query-state"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import {
  ApiKeyCreatedDialog,
  ApiKeyEditDialog,
  ApiKeyFormDialog,
  type ApiKeyListItem,
  apiKeyName,
  isLimited,
  scopeSummary,
  useApiKeyDelete,
  useApiKeysList,
} from "@/features/api-keys/manage"
import { useMyOrganizationsList } from "@/features/profile/organizations"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { formatDate } from "@/lib/format/date-time"
import { getIcon } from "@/lib/icons/registry"

const AddIcon = getIcon("actions", "add")
const EditIcon = getIcon("actions", "edit")
const DeleteIcon = getIcon("actions", "delete")
const ApiKeyIcon = getIcon("entities", "apiKey")

function keyName(key: ApiKeyListItem): string {
  return apiKeyName(key, "API key")
}

function expiryLabel(key: ApiKeyListItem): string {
  if (key.expiresAt === null) return "Sin caducidad"
  return `Caduca el ${formatDate(key.expiresAt)}`
}

/** The visible start of the key ("sk_ab…"), when Better Auth keeps one. */
function keyStart(key: ApiKeyListItem): string | null {
  if (key.start === null) return null
  return `${key.start}…`
}

/** The names of the user's organizations by id, to summarise a key's scope. */
function useOrganizationNames(): ReadonlyMap<string, string> {
  const organizations = useMyOrganizationsList()
  return useMemo(
    () =>
      new Map(
        (organizations.data ?? []).map((organization) => [
          organization.id,
          organization.name,
        ])
      ),
    [organizations.data]
  )
}

/** What a key that reaches less than its user reaches, under its name. */
function ScopeLine({
  apiKey,
  names,
}: {
  apiKey: ApiKeyListItem
  names: ReadonlyMap<string, string>
}) {
  if (!isLimited(apiKey.scope)) return null
  return (
    <Text variant="meta-sm" tone="muted">
      {scopeSummary(apiKey.scope, names)}
    </Text>
  )
}

/**
 * The user's own API keys on their profile: create one to hand to an AI so it
 * reads the documentation (`/llms.txt`) as them, limit what each reaches, and
 * revoke the ones no longer needed.
 */
export function ProfileApiKeysContent({ isAdmin }: { isAdmin: boolean }) {
  const list = useApiKeysList()
  const names = useOrganizationNames()
  const deleteApiKey = useApiKeyDelete()
  const [createOpen, setCreateOpen] = useState(false)
  const createdKeyDialog = useTargetDialog<string>()
  const editDialog = useTargetDialog<ApiKeyListItem>()
  const deleteDialog = useTargetConfirmDialog<ApiKeyListItem>({
    title: "Revocar API key",
    description: (key) =>
      `Esta acción no se puede deshacer. La IA que use "${keyName(key)}" dejará de poder leer la documentación.`,
    confirmLabel: "Revocar",
    onConfirm: (key) => deleteApiKey.mutateAsync({ id: key.id }),
  })

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero
          surface="profile-api-keys"
          action={
            <Button variant="outline" onClick={() => setCreateOpen(true)}>
              <AddIcon className="size-4" />
              Nueva API key
            </Button>
          }
        />

        <QueryState
          query={list}
          loading="Cargando API keys..."
          error={{ title: "No se pudieron cargar las API keys." }}
          isEmpty={(apiKeys) => apiKeys.length === 0}
          empty={{ title: "Aún no tienes ninguna." }}
        >
          {(apiKeys) => (
            <SoftCardList as="ul">
              {apiKeys.map((key) => (
                <li key={key.id} className="flex items-center gap-3 px-4 py-3">
                  <ApiKeyIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <Text variant="title" className="truncate">
                      {keyName(key)}
                    </Text>
                    <Text variant="meta-sm" tone="muted">
                      {expiryLabel(key)}
                    </Text>
                    <ScopeLine apiKey={key} names={names} />
                  </div>
                  {isLimited(key.scope) && (
                    <Badge variant="secondary">Limitada</Badge>
                  )}
                  {keyStart(key) && (
                    <Text variant="data" tone="muted">
                      {keyStart(key)}
                    </Text>
                  )}
                  <Hint label="Editar">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Editar ${keyName(key)}`}
                      onClick={() => editDialog.open(key)}
                    >
                      <EditIcon className="size-3.5" />
                    </Button>
                  </Hint>
                  <Hint label="Revocar">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Revocar ${keyName(key)}`}
                      disabled={
                        deleteApiKey.isPending &&
                        deleteApiKey.variables?.id === key.id
                      }
                      onClick={() => deleteDialog.open(key)}
                    >
                      <DeleteIcon className="size-3.5" />
                    </Button>
                  </Hint>
                </li>
              ))}
            </SoftCardList>
          )}
        </QueryState>

        <ApiKeyFormDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={createdKeyDialog.open}
          isAdmin={isAdmin}
        />
        <ApiKeyCreatedDialog
          {...createdKeyDialog.dialogProps}
          fullKey={createdKeyDialog.target}
        />
        <ApiKeyEditDialog
          {...editDialog.dialogProps}
          apiKey={editDialog.target}
          isAdmin={isAdmin}
        />
        <ConfirmDialog {...deleteDialog.confirmDialogProps} />
      </div>
    </PageShell>
  )
}
