import type { SyntheticEvent } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useUserPasswordSet } from "@/features/admin/users/hooks/use-user-mutations"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface UserPasswordFormValues {
  password: string
}

const emptyValues: UserPasswordFormValues = { password: "" }

const fields: DialogFieldDescriptor<UserPasswordFormValues>[] = [
  {
    kind: "password",
    key: "password",
    label: "Nueva contraseña",
    required: true,
    minLength: 8,
  },
]

interface UserPasswordDialogProps {
  userId: string | null
  userLabel?: string
  onOpenChange: (open: boolean) => void
}

export function UserPasswordDialog({
  userId,
  userLabel,
  onOpenChange,
}: UserPasswordDialogProps) {
  const setUserPassword = useUserPasswordSet()
  const open = !!userId
  const form = useDialogForm(open, emptyValues)
  const description = userLabel
    ? `Establece una nueva contraseña para ${userLabel}.`
    : "Establece una nueva contraseña."

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!userId) return
    await setUserPassword.mutateAsync({
      userId,
      newPassword: form.trimmed().password,
    })
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cambiar contraseña"
      description={description}
      onSubmit={handleSubmit}
      isPending={setUserPassword.isPending}
      submitLabel="Guardar"
      form={form}
      fields={fields}
    />
  )
}
