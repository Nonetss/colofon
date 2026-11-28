import type { ReactNode } from "react"
import { Text } from "@/components/shared/brand/typography"
import { Hint } from "@/components/shared/feedback/hint"
import { Button } from "@/components/ui/button"
import { CardAction } from "@/components/ui/card"
import { getIcon } from "@/lib/icon-registry"

const EditIcon = getIcon("actions", "edit")
const DeleteIcon = getIcon("actions", "delete")
const HistoryIcon = getIcon("actions", "history")

/** The icon buttons of an SSH card: usage (servers only), edit and delete. */
export function ItemActions({
  name,
  onUsage,
  onEdit,
  onDelete,
  deleting,
}: {
  name: string
  onUsage?: () => void
  onEdit: () => void
  onDelete: () => void
  deleting: boolean
}) {
  return (
    <CardAction className="flex items-center">
      {onUsage !== undefined && (
        <Hint label="Ver uso">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Ver el uso de ${name}`}
            onClick={onUsage}
          >
            <HistoryIcon className="size-3.5" />
          </Button>
        </Hint>
      )}
      <Hint label="Editar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Editar ${name}`}
          onClick={onEdit}
        >
          <EditIcon className="size-3.5" />
        </Button>
      </Hint>
      <Hint label="Eliminar">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Eliminar ${name}`}
          disabled={deleting}
          onClick={onDelete}
        >
          <DeleteIcon className="size-3.5" />
        </Button>
      </Hint>
    </CardAction>
  )
}

/** A labelled value inside a card. */
export function CardDetail({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col gap-1">
      <Text variant="label" tone="muted">
        {label}
      </Text>
      {children}
    </div>
  )
}
