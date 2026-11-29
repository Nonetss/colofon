import type { SyntheticEvent } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useUserBan } from "@/features/admin/users/hooks/use-user-mutations"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface UserBanFormValues {
  reason: string
}

const emptyValues: UserBanFormValues = { reason: "" }

const fields: DialogFieldDescriptor<UserBanFormValues>[] = [
  {
    kind: "text",
    key: "reason",
    label: "Motivo (opcional)",
    placeholder: "Incumplimiento de las normas",
  },
]

interface UserBanDialogProps {
  userId: string | null
  userLabel?: string
  onOpenChange: (open: boolean) => void
}

export function UserBanDialog({
  userId,
  userLabel,
  onOpenChange,
}: UserBanDialogProps) {
  const banUser = useUserBan()
  const open = !!userId
  const form = useDialogForm(open, emptyValues)
  const description = userLabel
    ? `${userLabel} no podrá iniciar sesión mientras esté baneado.`
    : "El usuario no podrá iniciar sesión mientras esté baneado."

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!userId) return
    const { reason } = form.trimmed()
    await banUser.mutateAsync({ userId, banReason: reason || undefined })
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Banear usuario"
      description={description}
      onSubmit={handleSubmit}
      isPending={banUser.isPending}
      submitLabel="Banear"
      submitVariant="destructive"
      form={form}
      fields={fields}
    />
  )
}
