import { Text } from "@/components/shared/brand/typography"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { HeroCount } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { ResourceOverview } from "@/components/shared/resource/resource-overview"
import { Button } from "@/components/ui/button"
import { ConfirmDialog } from "@/components/ui/confirm-dialog"
import { pendingSlugOf } from "@/features/content-repositories/manage"
import { GitCredentialsSection } from "@/features/profile/repositories/components/git-credentials-section"
import { MyRepositoryCard } from "@/features/profile/repositories/components/my-repositories/my-repository-card"
import { MyRepositoryFormDialog } from "@/features/profile/repositories/components/my-repositories/my-repository-form-dialog"
import { SharedRepositoriesSection } from "@/features/profile/repositories/components/shared-repositories/shared-repositories-section"
import type { MyRepositoryCardContext } from "@/features/profile/repositories/definitions/my-repository-actions.definition"
import {
  useMyRepositoriesList,
  useMyRepositoryDelete,
  useMyRepositorySync,
} from "@/features/profile/repositories/hooks/use-my-repositories"
import { useSharedRepositoriesList } from "@/features/profile/repositories/hooks/use-shared-repositories"
import { myRepositoryTexts } from "@/features/profile/repositories/model/repository-search"
import type { MyRepository } from "@/features/profile/repositories/model/types"
import { useEditDialog } from "@/hooks/dialog/use-edit-dialog"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"
import { useSearchRows } from "@/hooks/search/use-search-rows"
import { useTextQueryParam } from "@/hooks/url/use-query-param"
import { getIcon } from "@/lib/icons/registry"

const ContentRepositoryIcon = getIcon("entities", "contentRepository")
const AddIcon = getIcon("actions", "add")

const NO_REPOSITORIES: MyRepository[] = []

function ownRepositoriesOf(data: MyRepository[] | undefined) {
  if (data === undefined) return NO_REPOSITORIES
  return data
}

function deleteDescription(repository: MyRepository): string {
  if (repository.hosted) {
    return `Se borra "${repository.name}" de la plataforma con todo su historial git. Si no tienes una copia, se pierde.`
  }
  return `Se borra "${repository.name}" de la plataforma, con su clon. El repositorio git original no se toca.`
}

export function ProfileRepositoriesContent() {
  const list = useMyRepositoriesList()
  const deleteRepository = useMyRepositoryDelete()
  const syncRepository = useMyRepositorySync()

  const editDialog = useEditDialog<MyRepository>()
  const deleteDialog = useTargetConfirmDialog<MyRepository>({
    title: "Eliminar repositorio",
    description: deleteDescription,
    confirmLabel: "Eliminar",
    onConfirm: (repository) =>
      deleteRepository.mutateAsync({ slug: repository.slug }),
  })

  const repositories = ownRepositoriesOf(list.data)
  const sharedList = useSharedRepositoriesList()
  const sharedCount = sharedList.data?.length ?? 0
  const [query, setQuery] = useTextQueryParam("q", "")
  const shown = useSearchRows(repositories, query, myRepositoryTexts)
  const countLabel = repositories.length === 1 ? "repositorio" : "repositorios"
  const syncingSlug = pendingSlugOf(syncRepository)
  const busySlug = pendingSlugOf(deleteRepository, syncRepository)
  const cardContext: MyRepositoryCardContext = {
    onEdit: editDialog.openEdit,
    onDelete: deleteDialog.open,
  }

  return (
    <PageShell maxWidth="full">
      <ResourceOverview
        framed={false}
        surface="profile-repositories"
        heroMeta={
          <HeroCount
            segments={[
              {
                count: repositories.length,
                label: countLabel,
              },
            ]}
          />
        }
        heroAction={
          <Button onClick={editDialog.openCreate}>
            <AddIcon className="size-4" />
            Añadir repositorio
          </Button>
        }
        heroChildren={
          <Text
            as="p"
            variant="compact"
            tone="muted"
            className="border-y py-3 leading-relaxed"
          >
            Solo tú ves estos repositorios, y los miembros de las organizaciones
            con las que compartas cada uno: en el lector, en la búsqueda y en la
            IA a través del MCP. Se descargan por https y se sincronizan cada
            cinco minutos.
          </Text>
        }
        filters={
          repositories.length + sharedCount > 0 && (
            <SearchInput
              label="Buscar repositorios"
              placeholder="Buscar por nombre, slug o URL"
              value={query}
              onValueChange={setQuery}
              className="max-w-sm"
            />
          )
        }
        query={{
          data: list.data,
          isPending: list.isPending,
          isError: list.isError,
          refetch: list.refetch,
        }}
        loading="Cargando repositorios..."
        error={{
          icon: <ContentRepositoryIcon className="size-6" />,
          title: "No se pudieron cargar tus repositorios",
          description:
            "Comprueba tu conexión; si el problema continúa, inténtalo de nuevo más tarde.",
        }}
        isEmpty={() => shown.length === 0}
        hasActiveFilters={repositories.length > 0 && query.trim() !== ""}
        filteredEmpty={{
          icon: <ContentRepositoryIcon className="size-6" />,
          title: "Ninguno de tus repositorios coincide",
          description: `No tienes repositorios que contengan “${query.trim()}”.`,
          onClear: () => setQuery(""),
          clearLabel: "Borrar la búsqueda",
        }}
        empty={{
          icon: <ContentRepositoryIcon className="size-6" />,
          title: "Aún no has añadido ninguno",
          description:
            "Conecta un repositorio git con tus apuntes o tu documentación. Solo tú lo leerás aquí, hasta que lo compartas con una organización.",
          action: (
            <Button onClick={editDialog.openCreate}>Añadir repositorio</Button>
          ),
        }}
      >
        {() => (
          <div className="@container">
            <ul
              aria-label="Tus repositorios"
              className="grid gap-4 @3xl:grid-cols-2"
            >
              {shown.map((repository) => (
                <li key={repository.id} className="flex min-w-0">
                  <MyRepositoryCard
                    repository={repository}
                    context={cardContext}
                    onSync={(each) =>
                      syncRepository.mutate({ slug: each.slug })
                    }
                    syncing={syncingSlug === repository.slug}
                    busy={busySlug === repository.slug}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </ResourceOverview>

      <SharedRepositoriesSection query={query} />

      <GitCredentialsSection />

      <MyRepositoryFormDialog
        repository={editDialog.editing}
        {...editDialog.dialogProps}
      />

      <ConfirmDialog {...deleteDialog.confirmDialogProps} />
    </PageShell>
  )
}
