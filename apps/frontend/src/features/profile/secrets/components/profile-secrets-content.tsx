import { Text } from "@/components/shared/brand/typography"
import { FilteredEmpty } from "@/components/shared/data-display/list/filtered-empty"
import { StatusTag } from "@/components/shared/data-display/status/status-dot"
import { Hint } from "@/components/shared/feedback/hint"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { SectionHeading } from "@/components/shared/layout/section-heading"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { SecretFieldNames } from "@/features/profile/secrets/components/secret-field-names"
import { SecretOrigins } from "@/features/profile/secrets/components/secret-origins"
import { SharedSecretCard } from "@/features/profile/secrets/components/shared-secret-card"
import {
  allowedLabels,
  sharingLabel,
} from "@/features/profile/secrets/model/secret-labels"
import {
  secretTexts,
  sharedSecretTexts,
} from "@/features/profile/secrets/model/secret-search"
import {
  SecretFormDialog,
  type SecretListItem,
  SecretUsageSheet,
  type SharedSecretItem,
  useSecretDelete,
  useSecretsList,
} from "@/features/secrets/manage"
import { useEditDialog } from "@/hooks/dialog/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useTargetDialog } from "@/hooks/dialog/use-target-dialog"
import { useSearchRows } from "@/hooks/search/use-search-rows"
import { useTextQueryParam } from "@/hooks/url/use-query-param"
import { formatDate } from "@/lib/format/date-time"
import { getIcon } from "@/lib/icons/registry"

const AddIcon = getIcon("actions", "add")
const EditIcon = getIcon("actions", "edit")
const DeleteIcon = getIcon("actions", "delete")
const HistoryIcon = getIcon("actions", "history")
const SecretIcon = getIcon("entities", "secret")

const NO_SECRETS: SecretListItem[] = []
const NO_SHARED_SECRETS: SharedSecretItem[] = []

function ownSecretsOf(data: { secrets: SecretListItem[] } | undefined) {
  if (data === undefined) return NO_SECRETS
  return data.secrets
}

function sharedSecretsOf(data: { shared: SharedSecretItem[] } | undefined) {
  if (data === undefined) return NO_SHARED_SECRETS
  return data.shared
}

function lastUseLabel(secret: SecretListItem): string {
  if (secret.lastUsedAt === null) return "Sin usar"
  return `Usado el ${formatDate(secret.lastUsedAt)}`
}

/**
 * The user's secrets on their profile: credentials of their services that an
 * AI connected to the MCP uses through `request` without ever seeing them.
 * Values are write-only.
 */
export function ProfileSecretsContent() {
  const list = useSecretsList()
  const { data } = list
  const shared = sharedSecretsOf(data)
  const own = ownSecretsOf(data)
  const [query, setQuery] = useTextQueryParam("q", "")
  const shownOwn = useSearchRows(own, query, secretTexts)
  const shownShared = useSearchRows(shared, query, sharedSecretTexts)
  const enabled = data?.enabled === true
  const deleteSecret = useSecretDelete()
  const formDialog = useEditDialog<SecretListItem>()
  const usageSheet = useTargetDialog<SecretListItem>()
  const deleteDialog = useTargetConfirmDialog<SecretListItem>({
    title: "Eliminar secreto",
    description: (secret) =>
      `Esta acción no se puede deshacer. Los agentes dejarán de poder usar "${secret.name}".`,
    confirmLabel: "Eliminar",
    onConfirm: (secret) => deleteSecret.mutateAsync({ id: secret.id }),
  })

  return (
    <PageShell maxWidth="full">
      <div className="flex flex-col gap-6">
        <PageHero
          surface="profile-secrets"
          action={
            enabled && (
              <Button variant="outline" onClick={formDialog.openCreate}>
                <AddIcon className="size-4" />
                Nuevo secreto
              </Button>
            )
          }
        />

        {enabled && own.length + shared.length > 0 && (
          <SearchInput
            label="Buscar secretos"
            placeholder="Buscar por nombre, campo u origen"
            value={query}
            onValueChange={setQuery}
            className="max-w-sm"
          />
        )}

        <QueryState
          query={list}
          loading="Cargando secretos..."
          error={{ title: "No se pudieron cargar los secretos." }}
          isEmpty={(read) => read.enabled && read.secrets.length === 0}
          empty={{ title: "Aún no tienes ninguno." }}
        >
          {({ enabled }) => {
            if (!enabled) {
              return (
                <StateCard title="Los secretos no están configurados en este servidor (falta SECRETS_ENCRYPTION_KEY)." />
              )
            }
            if (own.length > 0 && shownOwn.length === 0) {
              return (
                <FilteredEmpty
                  message="Ninguno de tus secretos coincide con la búsqueda."
                  onClear={() => setQuery("")}
                  clearLabel="Borrar la búsqueda"
                />
              )
            }
            return (
              <div className="@container">
                <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
                  {shownOwn.map((secret) => (
                    <li key={secret.id} className="flex">
                      <Card className="w-full gap-4 py-4">
                        <CardHeader className="px-4">
                          <CardTitle className="flex min-w-0 items-center gap-2">
                            <SecretIcon
                              aria-hidden
                              className="size-4 shrink-0 text-muted-foreground"
                            />
                            <Text variant="title" className="truncate">
                              {secret.name}
                            </Text>
                          </CardTitle>
                          {secret.description !== null && (
                            <CardDescription>
                              <Text variant="compact" tone="muted">
                                {secret.description}
                              </Text>
                            </CardDescription>
                          )}
                          <CardAction className="flex items-center">
                            <Hint label="Ver uso">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Ver el uso de ${secret.name}`}
                                onClick={() => usageSheet.open(secret)}
                              >
                                <HistoryIcon className="size-3.5" />
                              </Button>
                            </Hint>
                            <Hint label="Editar">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Editar ${secret.name}`}
                                onClick={() => formDialog.openEdit(secret)}
                              >
                                <EditIcon className="size-3.5" />
                              </Button>
                            </Hint>
                            <Hint label="Eliminar">
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Eliminar ${secret.name}`}
                                disabled={
                                  deleteSecret.isPending &&
                                  deleteSecret.variables?.id === secret.id
                                }
                                onClick={() => deleteDialog.open(secret)}
                              >
                                <DeleteIcon className="size-3.5" />
                              </Button>
                            </Hint>
                          </CardAction>
                        </CardHeader>

                        <CardContent className="flex flex-1 flex-col gap-3 px-4">
                          <SecretFieldNames fields={secret.fields} />
                          <div className="flex flex-col gap-1">
                            <Text variant="label" tone="muted">
                              Orígenes
                            </Text>
                            <SecretOrigins origins={secret.origins} />
                          </div>
                          <div className="flex flex-col gap-1">
                            <Text variant="label" tone="muted">
                              Compartido con
                            </Text>
                            <Text variant="compact">
                              {sharingLabel(secret)}
                            </Text>
                          </div>
                        </CardContent>

                        <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
                          <Text
                            variant="meta-sm"
                            tone="muted"
                            className="mr-auto"
                          >
                            {lastUseLabel(secret)}
                          </Text>
                          {allowedLabels(secret).map((label) => (
                            <StatusTag key={label} dotTone="primary">
                              {label}
                            </StatusTag>
                          ))}
                          {secret.unreadable && (
                            <Text variant="meta-sm" tone="destructive">
                              No se puede descifrar: vuelve a escribir sus
                              valores.
                            </Text>
                          )}
                        </CardFooter>
                      </Card>
                    </li>
                  ))}
                </ul>
              </div>
            )
          }}
        </QueryState>

        {enabled && shownShared.length > 0 && (
          <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <SectionHeading as="h2" title="Compartidos contigo" />
              <Text as="p" variant="compact" tone="muted">
                Secretos de otros miembros de tus organizaciones. Tus agentes
                los usan con el prefijo de la organización; solo su propietario
                los edita.
              </Text>
            </div>
            <div className="@container">
              <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
                {shownShared.map((secret) => (
                  <li
                    key={`${secret.organization.id}-${secret.id}`}
                    className="flex"
                  >
                    <SharedSecretCard secret={secret} />
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <SecretFormDialog
          {...formDialog.dialogProps}
          secret={formDialog.editing}
        />
        <SecretUsageSheet
          {...usageSheet.dialogProps}
          secret={usageSheet.target}
        />
        <ConfirmDialog {...deleteDialog.confirmDialogProps} />
      </div>
    </PageShell>
  )
}
