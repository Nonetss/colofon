import { Text } from "@/components/shared/brand/typography"
import { MetadataDefinitionList } from "@/components/shared/data-display/metadata/metadata-cell"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { AppLink } from "@/components/ui/app-link"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useAdminStats } from "@/features/admin/overview/hooks/use-admin-stats"
import { getIcon } from "@/lib/icons/registry"

const ForwardIcon = getIcon("navigation", "forward")
const UsersIcon = getIcon("admin", "users")

/** One figure of the overview, or its placeholder while it loads. */
function StatValue({
  isPending,
  count,
}: {
  isPending: boolean
  count: number | undefined
}) {
  if (isPending) return <Skeleton className="mt-2 h-8 w-14" />
  return (
    <Text as="p" variant="stat" className="mt-1.5">
      {count ?? 0}
    </Text>
  )
}

export function AdminOverviewContent() {
  const { data, isPending } = useAdminStats()

  return (
    <PageShell maxWidth="full" padding="none">
      <div className="flex min-h-0 flex-1 flex-col gap-8">
        <PageHero
          surface="admin"
          description="Estado general de la aplicación."
        />

        <MetadataDefinitionList
          columns={3}
          className="dash-enter"
          context={{ data, isPending }}
          fields={[
            {
              key: "total",
              label: "Usuarios totales",
              value: ({ data, isPending }) => (
                <StatValue isPending={isPending} count={data?.total} />
              ),
            },
            {
              key: "admins",
              label: "Administradores",
              value: ({ data, isPending }) => (
                <StatValue isPending={isPending} count={data?.admins} />
              ),
            },
            {
              key: "banned",
              label: "Usuarios baneados",
              tone: "destructive",
              value: ({ data, isPending }) => (
                <StatValue isPending={isPending} count={data?.banned} />
              ),
            },
          ]}
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <Text as="p" variant="title">
              Gestión de usuarios
            </Text>
            <Text
              as="p"
              variant="compact"
              tone="muted"
              className="mt-0.5 leading-relaxed"
            >
              Crea cuentas, cambia contraseñas, banea o elimina usuarios.
            </Text>
          </div>
          <Button
            variant="outline"
            render={<AppLink href="/admin/users" />}
            nativeButton={false}
          >
            <UsersIcon className="size-4" />
            Ir a usuarios
            <ForwardIcon className="size-4" />
          </Button>
        </div>
      </div>
    </PageShell>
  )
}
