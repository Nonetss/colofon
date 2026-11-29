import type { RowActionDescriptor } from "@/components/shared/data-display/row-actions/row-action-items"
import type { MyRepository } from "@/features/profile/repositories/model/types"
import { iconRef } from "@/lib/icons/registry"

export interface MyRepositoryCardContext {
  onEdit: (repository: MyRepository) => void
  onDelete: (repository: MyRepository) => void
}

/** The card's menu; syncing has its own button on the card. */
export const myRepositoryActions: RowActionDescriptor<
  MyRepository,
  MyRepositoryCardContext
>[] = [
  {
    key: "edit",
    label: "Editar",
    icon: iconRef("actions", "edit"),
    onSelect: (repository, ctx) => ctx.onEdit(repository),
  },
  {
    key: "delete",
    label: "Eliminar",
    icon: iconRef("actions", "delete"),
    destructive: true,
    onSelect: (repository, ctx) => ctx.onDelete(repository),
  },
]
