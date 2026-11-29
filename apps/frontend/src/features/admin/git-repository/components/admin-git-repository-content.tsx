import { Text, textVariants } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { CopyableUrl } from "@/components/shared/form/copy/copyable-url"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { AppLink } from "@/components/ui/app-link"
import { Button } from "@/components/ui/button"
import { GitBrowser } from "@/features/admin/git-repository/components/git-browser"
import { repositoryNamed } from "@/features/admin/git-repository/model/git-location"
import { useHostedRepositoriesList } from "@/features/admin/shared"
import { getIcon } from "@/lib/icons/registry"
import { appSurfaces } from "@/lib/navigation/app-surfaces"
import { cn } from "@/lib/utils"

const BackIcon = getIcon("navigation", "back")
const ContentRepositoryIcon = getIcon("entities", "contentRepository")

/** The code screen of the hosted repository `slug`. */
export function AdminGitRepositoryContent({ slug }: { slug: string }) {
  const { data, isPending, isError, refetch } = useHostedRepositoriesList()

  return (
    <PageShell maxWidth="full" padding="none">
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <AppLink
          href={appSurfaces["admin-git"].path}
          className={cn(
            "-ml-1 flex w-fit items-center gap-1 transition-colors hover:text-foreground",
            textVariants({ role: "status", tone: "muted" })
          )}
        >
          <BackIcon className="size-3" />
          {appSurfaces["admin-git"].label}
        </AppLink>
        <QueryState
          query={{ data, isPending, isError, refetch }}
          loading="Cargando repositorio..."
          error={{
            icon: <ContentRepositoryIcon className="size-6" />,
            title: "No se pudo cargar el repositorio",
            description:
              "Comprueba tu conexión y tus permisos; si el problema continúa, inténtalo de nuevo más tarde.",
          }}
          isEmpty={(repositories) =>
            repositoryNamed(repositories, slug) === undefined
          }
          empty={{
            icon: <ContentRepositoryIcon className="size-6" />,
            title: "No hay ningún repositorio alojado con ese nombre",
            description: `“${slug}” no existe o no está alojado en la plataforma.`,
            action: (
              <Button
                variant="outline"
                render={<AppLink href={appSurfaces["admin-git"].path} />}
                nativeButton={false}
              >
                Ver los repositorios
              </Button>
            ),
          }}
        >
          {(repositories) => {
            const repository = repositoryNamed(repositories, slug)
            if (repository === undefined) return null
            return (
              <>
                <PageHero
                  surface="admin-git-repository"
                  title={repository.name}
                  description={
                    <Text variant="data" tone="muted">
                      {repository.slug} · publica {repository.ref}
                    </Text>
                  }
                />
                {repository.pushUrl !== null && (
                  <CopyableUrl
                    label="Git"
                    labelPlacement="inline"
                    url={repository.pushUrl}
                    copyLabel={`Copiar la URL de git de ${repository.name}`}
                  />
                )}
                <GitBrowser repository={repository} />
              </>
            )
          }}
        </QueryState>
      </div>
    </PageShell>
  )
}
