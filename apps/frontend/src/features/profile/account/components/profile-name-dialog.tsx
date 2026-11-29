import type { SyntheticEvent } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useProfileNameUpdate } from "@/features/profile/account/hooks/use-profile-mutations"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface ProfileNameFormValues {
  name: string
}

const fields: DialogFieldDescriptor<ProfileNameFormValues>[] = [
  { kind: "text", key: "name", label: "Nombre", required: true },
]

interface ProfileNameDialogProps {
  open: boolean
  currentName: string
  onOpenChange: (open: boolean) => void
}

export function ProfileNameDialog({
  open,
  currentName,
  onOpenChange,
}: ProfileNameDialogProps) {
  const updateName = useProfileNameUpdate()
  const form = useDialogForm(open, { name: "" }, { name: currentName })

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    await updateName.mutateAsync({ name: form.trimmed().name })
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Editar nombre"
      description="Este es el nombre que verán otros usuarios."
      onSubmit={handleSubmit}
      isPending={updateName.isPending}
      submitDisabled={!form.values.name.trim()}
      submitLabel="Guardar"
      form={form}
      fields={fields}
    />
  )
}
