import { Text } from "@/components/shared/brand/typography"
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
  sharingLabel,
} from "@/features/profile/ssh/model/ssh-labels"
import type {
  SharedSshCredentialItem,
  SshCredentialItem,
} from "@/features/ssh/manage"
import { getIcon } from "@/lib/icon-registry"

const CredentialIcon = getIcon("entities", "sshCredential")
const OrganizationIcon = getIcon("entities", "organization")

type Kinded = Pick<SshCredentialItem, "kind" | "hasPassphrase">

function kindLabel(credential: Kinded): string {
  if (credential.kind === "password") return "Contraseña"
  if (credential.hasPassphrase) return "Clave privada con frase de paso"
  return "Clave privada"
}

function Unreadable({ unreadable }: { unreadable: boolean }) {
  if (!unreadable) return null
  return (
    <Text variant="meta-sm" tone="destructive">
      No se puede descifrar: vuelve a escribir su contraseña o clave.
    </Text>
  )
}

function SharedCredentialCard({
  credential,
}: {
  credential: SharedSshCredentialItem
}) {
  return (
    <Card className="w-full gap-4 py-4">
      <CardHeader className="px-4">
        <CardTitle className="flex min-w-0 items-center gap-2">
          <OrganizationIcon
            aria-hidden
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Text variant="title" className="truncate">
            {credential.reference}
          </Text>
        </CardTitle>
        <CardDescription>
          <Text variant="compact" tone="muted">
            De {credential.ownerName}, a través de{" "}
            {credential.organization.name}
          </Text>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 px-4">
        {credential.description !== null && (
          <Text as="p" variant="compact" tone="muted">
            {credential.description}
          </Text>
        )}
        <CardDetail label="Usuario">
          <Text variant="data">{credential.username}</Text>
        </CardDetail>
        <CardDetail label="Tipo">
          <Text variant="compact">{kindLabel(credential)}</Text>
        </CardDetail>
      </CardContent>
      <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
        <Unreadable unreadable={credential.unreadable} />
      </CardFooter>
    </Card>
  )
}

/** The user's SSH credentials and, read-only, those shared with them. */
export function SshCredentialsTab({
  credentials,
  shared,
  onEdit,
  onDelete,
  deletingId,
}: {
  credentials: SshCredentialItem[]
  shared: SharedSshCredentialItem[]
  onEdit: (credential: SshCredentialItem) => void
  onDelete: (credential: SshCredentialItem) => void
  deletingId: string | null
}) {
  return (
    <div className="flex flex-col gap-6">
      {credentials.length === 0 && (
        <StateCard title="Aún no tienes credenciales. Solo se crean aquí: tu IA nunca ve una contraseña ni una clave." />
      )}
      {credentials.length > 0 && (
        <div className="@container">
          <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
            {credentials.map((credential) => (
              <li key={credential.id} className="flex">
                <Card className="w-full gap-4 py-4">
                  <CardHeader className="px-4">
                    <CardTitle className="flex min-w-0 items-center gap-2">
                      <CredentialIcon
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      <Text variant="title" className="truncate">
                        {credential.name}
                      </Text>
                    </CardTitle>
                    {credential.description !== null && (
                      <CardDescription>
                        <Text variant="compact" tone="muted">
                          {credential.description}
                        </Text>
                      </CardDescription>
                    )}
                    <ItemActions
                      name={credential.name}
                      onEdit={() => onEdit(credential)}
                      onDelete={() => onDelete(credential)}
                      deleting={deletingId === credential.id}
                    />
                  </CardHeader>
                  <CardContent className="flex flex-1 flex-col gap-3 px-4">
                    <CardDetail label="Usuario">
                      <Text variant="data">{credential.username}</Text>
                    </CardDetail>
                    <CardDetail label="Tipo">
                      <Text variant="compact">{kindLabel(credential)}</Text>
                    </CardDetail>
                    {credential.publicKeyFingerprint !== null && (
                      <CardDetail label="Clave pública">
                        <Text variant="data" tone="muted" className="break-all">
                          {credential.publicKeyFingerprint}
                        </Text>
                      </CardDetail>
                    )}
                    <CardDetail label="Servidores que la usan">
                      <Text variant="data">
                        {namesLabel(credential.servers, "Ninguno")}
                      </Text>
                    </CardDetail>
                    <CardDetail label="Compartida con">
                      <Text variant="compact">
                        {sharingLabel(credential.organizations)}
                      </Text>
                    </CardDetail>
                  </CardContent>
                  <CardFooter className="flex-wrap gap-x-3 gap-y-1 border-t px-4 pt-3!">
                    <Unreadable unreadable={credential.unreadable} />
                  </CardFooter>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shared.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <SectionHeading as="h2" title="Compartidas contigo" />
            <Text as="p" variant="compact" tone="muted">
              Credenciales de otros miembros de tus organizaciones. Puedes
              elegirlas para tus servidores sin verlas; solo su propietario las
              edita.
            </Text>
          </div>
          <div className="@container">
            <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
              {shared.map((credential) => (
                <li key={credential.reference} className="flex">
                  <SharedCredentialCard credential={credential} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  )
}
