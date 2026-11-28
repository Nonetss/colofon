import { Text } from "@/components/shared/brand/typography"
import { StateCard } from "@/components/shared/feedback/state-card"
import {
  Card,
  CardContent,
  CardDescription,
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
import type { SshGroupItem } from "@/features/ssh/manage"
import { getIcon } from "@/lib/icon-registry"

const GroupIcon = getIcon("entities", "sshGroup")

/** The user's server groups: what they share with their organizations. */
export function SshGroupsTab({
  groups,
  onEdit,
  onDelete,
  deletingId,
}: {
  groups: SshGroupItem[]
  onEdit: (group: SshGroupItem) => void
  onDelete: (group: SshGroupItem) => void
  deletingId: string | null
}) {
  if (groups.length === 0) {
    return (
      <StateCard title="Aún no tienes grupos. Un grupo reúne servidores tuyos para compartirlos con una organización." />
    )
  }
  return (
    <div className="@container">
      <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
        {groups.map((group) => (
          <li key={group.id} className="flex">
            <Card className="w-full gap-4 py-4">
              <CardHeader className="px-4">
                <CardTitle className="flex min-w-0 items-center gap-2">
                  <GroupIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <Text variant="title" className="truncate">
                    {group.name}
                  </Text>
                </CardTitle>
                {group.description !== null && (
                  <CardDescription>
                    <Text variant="compact" tone="muted">
                      {group.description}
                    </Text>
                  </CardDescription>
                )}
                <ItemActions
                  name={group.name}
                  onEdit={() => onEdit(group)}
                  onDelete={() => onDelete(group)}
                  deleting={deletingId === group.id}
                />
              </CardHeader>
              <CardContent className="flex flex-1 flex-col gap-3 px-4">
                <CardDetail label="Servidores">
                  <Text variant="data">
                    {namesLabel(group.servers, "Ninguno")}
                  </Text>
                </CardDetail>
                <CardDetail label="Compartido con">
                  <Text variant="compact">
                    {sharingLabel(group.organizations)}
                  </Text>
                </CardDetail>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  )
}
