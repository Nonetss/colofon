import type { SyntheticEvent } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface NoticeMessageValues {
  message: string
}

const emptyValues: NoticeMessageValues = { message: "" }

/**
 * A dialog asking for one message about a notice: the reason when
 * withdrawing it, the answer when replying. `onSubmit` gets the trimmed
 * message and closes the dialog once it resolves.
 */
export function NoticeMessageDialog({
  open,
  onOpenChange,
  title,
  description,
  label,
  placeholder,
  required,
  submitLabel,
  submitVariant,
  isPending,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  label: string
  placeholder: string
  required: boolean
  submitLabel: string
  submitVariant?: "destructive"
  isPending: boolean
  onSubmit: (message: string) => Promise<unknown>
}) {
  const form = useDialogForm(open, emptyValues)
  const fields: DialogFieldDescriptor<NoticeMessageValues>[] = [
    { kind: "textarea", key: "message", label, placeholder, required, rows: 4 },
  ]

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    await onSubmit(form.trimmed().message)
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      onSubmit={handleSubmit}
      isPending={isPending}
      submitLabel={submitLabel}
      submitVariant={submitVariant}
      form={form}
      fields={fields}
    />
  )
}
