import { boxVariants } from "@/components/shared/brand/box"
import { Text } from "@/components/shared/brand/typography"
import { MetadataCell } from "@/components/shared/data-display/metadata/metadata-cell"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { CopyableUrl } from "@/components/shared/form/copy/copyable-url"
import { Button } from "@/components/ui/button"
import {
  ContentPathCell,
  RepositorySyncError,
  RepositorySyncStatus,
} from "@/features/content-repositories/manage"
import {
  type MyRepositoryCardContext,
  myRepositoryActions,
} from "@/features/profile/repositories/definitions/my-repository-actions.definition"
import type { MyRepository } from "@/features/profile/repositories/model/types"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const ContentRepositoryIcon = getIcon("entities", "contentRepository")

function shareLabel(
  organization: MyRepository["organizations"][number]
): string {
  if (organization.canEdit) return organization.name
  return `${organization.name} (solo lectura)`
}

function sharingOf(repository: MyRepository): string {
  if (repository.organizations.length === 0) return "Solo tú"
  return repository.organizations.map(shareLabel).join(", ")
}
const RefreshIcon = getIcon("actions", "refresh")

interface MyRepositoryCardProps {
  repository: MyRepository
  context: MyRepositoryCardContext
  onSync: (repository: MyRepository) => void
  /** A sync of this repository is running. */
  syncing: boolean
  /** A delete or sync of this repository is running. */
  busy: boolean
}

/** One of the user's repositories: where it comes from and how its sync went. */
export function MyRepositoryCard({
  repository,
  context,
  onSync,
  syncing,
  busy,
}: MyRepositoryCardProps) {
  return (
    <article
      className={cn(
        "dash-enter flex w-full min-w-0 flex-col transition-opacity",
        boxVariants(),
        busy && "opacity-60"
      )}
      aria-busy={busy}
    >
      <header className="flex min-w-0 items-start gap-3 p-4">
        <span aria-hidden className="mt-0.5 shrink-0 text-primary">
          <ContentRepositoryIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text as="h2" variant="title" className="truncate">
            {repository.name}
          </Text>
          <Text variant="data" tone="muted" className="truncate">
            /{repository.slug}
          </Text>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => onSync(repository)}
        >
          <RefreshIcon className={cn("size-3.5", syncing && "animate-spin")} />
          Sincronizar
        </Button>
        <RowActions
          actions={myRepositoryActions}
          item={repository}
          context={context}
          accessibleLabel={repository.name}
          disabled={busy}
        />
      </header>

      <div className="@container border-t px-4 py-3">
        <dl className="grid gap-x-6 gap-y-3 @md:grid-cols-[minmax(0,1fr)_auto]">
          {repository.pushUrl === null && (
            <MetadataCell as="dl" label="Repositorio git">
              <Text variant="data" className="block truncate">
                {repository.url}
              </Text>
            </MetadataCell>
          )}
          {repository.pushUrl !== null && (
            <MetadataCell as="dl" label="Alojado en la plataforma">
              <CopyableUrl
                url={repository.pushUrl}
                copyLabel={`Copiar la URL de git de ${repository.name}`}
              />
            </MetadataCell>
          )}
          <MetadataCell as="dl" label="Rama">
            <Text variant="data" className="block truncate">
              {repository.ref}
            </Text>
          </MetadataCell>
          <ContentPathCell path={repository.path} />
          <MetadataCell as="dl" label="Compartido con">
            <Text className="block truncate">{sharingOf(repository)}</Text>
          </MetadataCell>
          {!repository.mcpEditing && (
            <MetadataCell as="dl" label="Edición por MCP">
              <Text>Desactivada</Text>
            </MetadataCell>
          )}
          <RepositorySyncStatus
            repository={repository}
            className="@md:col-span-2"
          />
        </dl>
        <RepositorySyncError repository={repository} />
      </div>
    </article>
  )
}
