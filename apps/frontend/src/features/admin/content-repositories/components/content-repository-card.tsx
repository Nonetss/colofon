import { boxVariants } from "@/components/shared/brand/box"
import { Text } from "@/components/shared/brand/typography"
import { MetadataCell } from "@/components/shared/data-display/metadata/metadata-cell"
import { RowActions } from "@/components/shared/data-display/row-actions/row-action-items"
import { CopyableUrl } from "@/components/shared/form/copy/copyable-url"
import { Button } from "@/components/ui/button"
import {
  type ContentRepositoryCardContext,
  contentRepositoryActions,
} from "@/features/admin/content-repositories/definitions/content-repository-actions.definition"
import type { ContentRepository } from "@/features/admin/content-repositories/model/types"
import {
  ContentPathCell,
  RepositorySyncError,
  RepositorySyncStatus,
} from "@/features/content-repositories/manage"
import { getIcon } from "@/lib/icons/registry"
import { cn } from "@/lib/utils"

const ContentRepositoryIcon = getIcon("entities", "contentRepository")
const RefreshIcon = getIcon("actions", "refresh")

interface ContentRepositoryCardProps {
  repository: ContentRepository
  context: ContentRepositoryCardContext
  onSync: (repository: ContentRepository) => void
  /** A sync of this repository is running. */
  syncing: boolean
  /** A delete or sync of this repository is running. */
  busy: boolean
}

/** Where the content comes from: the platform itself or a git URL. */
function RepositorySource({ repository }: { repository: ContentRepository }) {
  if (repository.hosted) {
    return (
      <MetadataCell as="dl" label="Alojado en la plataforma">
        <Text variant="compact" tone="muted">
          Clónalo y haz push con la URL de abajo.
        </Text>
      </MetadataCell>
    )
  }
  return (
    <MetadataCell as="dl" label="Repositorio git">
      <Text variant="data" className="block truncate">
        {repository.url}
      </Text>
    </MetadataCell>
  )
}

/**
 * One content repository: who it is, where it comes from, how its last sync
 * went and, at the bottom, the catalog URL writers paste into their editor.
 */
export function ContentRepositoryCard({
  repository,
  context,
  onSync,
  syncing,
  busy,
}: ContentRepositoryCardProps) {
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
            {repository.slug}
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
          actions={contentRepositoryActions}
          item={repository}
          context={context}
          accessibleLabel={repository.name}
          disabled={busy}
        />
      </header>

      <div className="@container border-t px-4 py-3">
        <dl className="grid gap-x-6 gap-y-3 @md:grid-cols-[minmax(0,1fr)_auto]">
          <RepositorySource repository={repository} />
          <MetadataCell as="dl" label="Rama">
            <Text variant="data" className="block truncate">
              {repository.ref}
            </Text>
          </MetadataCell>
          <ContentPathCell path={repository.path} />
          {!repository.mcpEditing && (
            <MetadataCell as="dl" label="Edición por MCP">
              <Text>Desactivada</Text>
            </MetadataCell>
          )}
          <RepositorySyncStatus
            repository={repository}
            hosted={repository.hosted}
            className="@md:col-span-2"
          />
        </dl>
        <RepositorySyncError repository={repository} />
      </div>

      <footer className="mt-auto flex flex-col gap-3 border-t px-4 py-3">
        {repository.pushUrl !== null && (
          <CopyableUrl
            label="URL de git"
            url={repository.pushUrl}
            copyLabel={`Copiar la URL de git de ${repository.name}`}
          />
        )}
        <CopyableUrl
          label="Catálogo para el editor"
          url={repository.catalogUrl}
          copyLabel={`Copiar la URL del catálogo de ${repository.name}`}
        />
      </footer>
    </article>
  )
}
