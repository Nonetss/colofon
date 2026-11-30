import type { Session, User } from "better-auth"
import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { MetadataDefinitionList } from "@/components/shared/data-display/metadata/metadata-cell"
import { StatusTag } from "@/components/shared/data-display/status/status-dot"
import { Hint } from "@/components/shared/feedback/hint"
import { PageShell } from "@/components/shared/layout/page-shell"
import { UserAvatar } from "@/components/shared/user/user-avatar"
import { Button } from "@/components/ui/button"
import { ProfileNameDialog } from "@/features/profile/account/components/profile-name-dialog"
import { ProfilePasswordDialog } from "@/features/profile/account/components/profile-password-dialog"
import { authClient } from "@/lib/auth/client"
import { formatDate } from "@/lib/format/date-time"
import { userDisplayName } from "@/lib/format/user-display"
import { getIcon } from "@/lib/icons/registry"

const EditIcon = getIcon("actions", "edit")

export type ProfileAccountPageProps = {
  user: User
  session: Session
}

/** The role the admin plugin attaches to a user; `user` without one. */
function roleOf(user: object): string {
  if ("role" in user && typeof user.role === "string") return user.role
  return "user"
}

/** The live session's user once it loads, else the server's. */
function currentUser(session: { user: User } | null, initial: User): User {
  if (session === null) return initial
  return session.user
}

function roleLabelOf(role: string): string {
  if (role === "admin") return "Administrador"
  if (role === "pending") return "Pendiente"
  return "Usuario"
}

export function ProfileAccountContent({
  user: initialUser,
}: ProfileAccountPageProps) {
  const { data: session } = authClient.useSession()
  const user = currentUser(session, initialUser)

  const [editNameOpen, setEditNameOpen] = useState(false)
  const [changePasswordOpen, setChangePasswordOpen] = useState(false)

  if (!user) return null

  const displayName = userDisplayName(user)

  const role = roleOf(user)
  const { createdAt, emailVerified } = user

  const roleLabel = roleLabelOf(role)

  return (
    <PageShell maxWidth="full">
      <div className="flex min-h-0 flex-1 flex-col gap-8">
        <div className="flex items-center gap-4">
          <UserAvatar displayName={displayName} email={user.email} size="lg" />
          <div className="min-w-0">
            <Text as="h1" variant="display" className="truncate">
              {displayName}
            </Text>
            <Text as="p" tone="muted" className="truncate">
              {user.email}
            </Text>
            <Text
              as="p"
              variant="status"
              tone="muted"
              className="mt-1.5 flex items-center gap-2"
            >
              <StatusTag dotTone="primary">{roleLabel}</StatusTag>
              {emailVerified && (
                <>
                  <span className="text-border">·</span>
                  Verificado
                </>
              )}
            </Text>
          </div>
        </div>

        <MetadataDefinitionList
          columns={2}
          context={{ displayName, user, createdAt }}
          fields={[
            {
              key: "name",
              label: "Nombre",
              value: ({ displayName }) => displayName,
              action: (
                <Hint label="Editar nombre">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Editar nombre"
                    onClick={() => setEditNameOpen(true)}
                  >
                    <EditIcon className="size-3.5" />
                  </Button>
                </Hint>
              ),
            },
            {
              key: "email",
              label: "Email",
              value: ({ user }) => user.email,
            },
            {
              key: "password",
              label: "Contraseña",
              value: () => (
                <>
                  <span aria-hidden="true">••••••••</span>
                  <span className="sr-only">Oculta</span>
                </>
              ),
              action: (
                <Hint label="Cambiar contraseña">
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Cambiar contraseña"
                    onClick={() => setChangePasswordOpen(true)}
                  >
                    <EditIcon className="size-3.5" />
                  </Button>
                </Hint>
              ),
            },
            {
              key: "id",
              label: "ID de cuenta",
              value: ({ user }) => (
                <Text variant="data" className="select-all">
                  {user.id}
                </Text>
              ),
            },
            {
              key: "createdAt",
              label: "Miembro desde",
              hidden: ({ createdAt }) => !createdAt,
              value: ({ createdAt }) => (
                <span className="tabular-nums">
                  {!!createdAt && formatDate(createdAt)}
                </span>
              ),
            },
          ]}
        />

        <ProfileNameDialog
          open={editNameOpen}
          currentName={user.name ?? ""}
          onOpenChange={setEditNameOpen}
        />
        <ProfilePasswordDialog
          open={changePasswordOpen}
          onOpenChange={setChangePasswordOpen}
        />
      </div>
    </PageShell>
  )
}
