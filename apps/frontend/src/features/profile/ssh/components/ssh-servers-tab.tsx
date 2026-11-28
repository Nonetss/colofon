import { Text } from "@/components/shared/brand/typography"
import { StatusTag } from "@/components/shared/data-display/status-dot"
import { StateCard } from "@/components/shared/feedback/state-card"
import { SectionHeading } from "@/components/shared/layout/section-heading"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  CardDetail,
  ItemActions,
} from "@/features/profile/ssh/components/item-actions"
import {
  namesLabel,
  statusLabel,
} from "@/features/profile/ssh/model/ssh-labels"
import type { SharedSshServerItem, SshServerItem } from "@/features/ssh/manage"
import { formatDate } from "@/lib/format"
import { getIcon } from "@/lib/icon-registry"

const ServerIcon = getIcon("entities", "sshServer")
const OrganizationIcon = getIcon("entities", "organization")

function lastUseLabel(server: SshServerItem): string {
  if (server.lastUsedAt === null) return "Sin usar"
  return `Usado el ${formatDate(server.lastUsedAt)}`
}

function credentialLabel(server: SshServerItem): string {
  if (server.credential === null) return "Ninguna"
  return `${server.credential.reference} · ${server.credential.username}`
}

function StatusLine({ status }: { status: SshServerItem["status"] }) {
  if (status === "usable") {
    return <StatusTag dotTone="primary">{statusLabel(status)}</StatusTag>
  }
  return (
    <Text variant="meta-sm" tone="destructive">
      {statusLabel(status)}
    </Text>
  )
}

function ServerCard({
  server,
  onUsage,
  onEdit,
  onDelete,
  deleting,
}: {
  server: SshServerItem
  onUsage: () => void
  onEdit: () => void
  onDelete: () => void
  deleting: boolean
}) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex min-w-0 items-center gap-2">
          <ServerIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Text variant="title" className="truncate">
            {server.name}
          </Text>
        </CardTitle>
        {server.description !== null && (
          <CardDescription>
            <Text variant="compact" tone="muted">
              {server.description}
            </Text>
          </CardDescription>
        )}
        <ItemActions
          name={server.name}
          onUsage={onUsage}
          onEdit={onEdit}
          onDelete={onDelete}
          deleting={deleting}
        />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 px-4">
        <CardDetail label="Dirección">
          <Text variant="data">
            {server.host}:{server.port}
          </Text>
        </CardDetail>
        <CardDetail label="Credencial">
          <Text variant="data">{credentialLabel(server)}</Text>
        </CardDetail>
        <CardDetail label="Clave del servidor">
          <Text variant="data" tone="muted" className="break-all">
            {server.hostKeyFingerprint}
          </Text>
        </CardDetail>
        <CardDetail label="Grupos">
          <Text variant="compact">{namesLabel(server.groups, "Ninguno")}</Text>
        </CardDetail>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Text variant="meta-sm" tone="muted" className="mr-auto">
          {lastUseLabel(server)}
        </Text>
        <StatusLine status={server.status} />
      </CardFooter>
    </Card>
  )
}

function SharedServerCard({ server }: { server: SharedSshServerItem }) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex min-w-0 items-center gap-2">
          <OrganizationIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Text variant="title" className="truncate">
            {server.address}
          </Text>
        </CardTitle>
        <CardDescription>
          <Text variant="compact" tone="muted">
            De {server.ownerName}, en el grupo {server.group.name} de{" "}
            {server.organization.name}
          </Text>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 px-4">
        {server.description !== null && (
          <Text as="p" variant="compact" tone="muted">
            {server.description}
          </Text>
        )}
        <CardDetail label="Dirección">
          <Text variant="data">
            {server.host}:{server.port}
          </Text>
        </CardDetail>
        {server.username !== null && (
          <CardDetail label="Entra como">
            <Text variant="data">{server.username}</Text>
          </CardDetail>
        )}
      </CardContent>
      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <StatusLine status={server.status} />
      </CardFooter>
    </Card>
  )
}

/** The user's SSH servers and, read-only, those of groups shared with them. */
export function SshServersTab({
  servers,
  shared,
  onUsage,
  onEdit,
  onDelete,
  deletingId,
}: {
  servers: SshServerItem[]
  shared: SharedSshServerItem[]
  onUsage: (server: SshServerItem) => void
  onEdit: (server: SshServerItem) => void
  onDelete: (server: SshServerItem) => void
  deletingId: string | null
}) {
  return (
    <div className="flex flex-col gap-6">
      {servers.length === 0 && (
        <StateCard title="Aún no tienes servidores. Crea una credencial y después el servidor, o pídeselo a tu IA con ssh_save_server." />
      )}
      {servers.length > 0 && (
        <div className="@container">
          <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
            {servers.map((server) => (
              <li key={server.id} className="flex">
                <ServerCard
                  server={server}
                  onUsage={() => onUsage(server)}
                  onEdit={() => onEdit(server)}
                  onDelete={() => onDelete(server)}
                  deleting={deletingId === server.id}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
      {shared.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <SectionHeading as="h2" title="Compartidos contigo" />
            <Text as="p" variant="compact" tone="muted">
              Servidores de los grupos que te comparten tus organizaciones. Tu
              IA los llama por su dirección completa; solo su propietario los
              edita.
            </Text>
          </div>
          <div className="@container">
            <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
              {shared.map((server) => (
                <li key={server.address} className="flex">
                  <SharedServerCard server={server} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  )
}
