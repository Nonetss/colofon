import type { SyntheticEvent } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useProfilePasswordChange } from "@/features/profile/account/hooks/use-profile-mutations"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface ProfilePasswordFormValues {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}

const emptyValues: ProfilePasswordFormValues = {
  currentPassword: "",
  newPassword: "",
  confirmPassword: "",
}

const fields: DialogFieldDescriptor<ProfilePasswordFormValues>[] = [
  {
    kind: "password",
    key: "currentPassword",
    label: "Contraseña actual",
    required: true,
    autoComplete: "current-password",
  },
  {
    kind: "password",
    key: "newPassword",
    label: "Nueva contraseña",
    required: true,
    minLength: 8,
    autoComplete: "new-password",
  },
  {
    kind: "password",
    key: "confirmPassword",
    label: "Confirmar contraseña",
    required: true,
    minLength: 8,
    autoComplete: "new-password",
  },
]

interface ProfilePasswordDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function ProfilePasswordDialog({
  open,
  onOpenChange,
}: ProfilePasswordDialogProps) {
  const changePassword = useProfilePasswordChange()
  const form = useDialogForm(open, emptyValues)

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { currentPassword, newPassword, confirmPassword } = form.trimmed()

    if (newPassword !== confirmPassword) {
      form.setError("confirmPassword", "Las contraseñas no coinciden")
      return
    }

    await changePassword.mutateAsync({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    })
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Cambiar contraseña"
      description="Se cerrará la sesión en tus otros dispositivos."
      onSubmit={handleSubmit}
      isPending={changePassword.isPending}
      submitLabel="Guardar"
      form={form}
      fields={fields}
    />
  )
}
