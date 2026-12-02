import { type SyntheticEvent, useEffect, useState } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { ApiKeyScopeFields } from "@/features/api-keys/manage/components/api-key-scope-fields"
import { useApiKeyUpdate } from "@/features/api-keys/manage/hooks/use-api-keys"
import {
  draftOf,
  scopeOfDraft,
  unlimitedDraft,
} from "@/features/api-keys/manage/model/scope"
import type { ApiKeyListItem } from "@/features/api-keys/manage/model/types"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

interface EditFormValues {
  name: string
}

/** Better Auth's default `maximumNameLength`, which `v1.apiKey.update` checks. */
const MAX_NAME_LENGTH = 32

const fields: DialogFieldDescriptor<EditFormValues>[] = [
  {
    kind: "text",
    key: "name",
    label: "Nombre",
    placeholder: "Ej. Claude Code en el portátil",
    required: true,
  },
]

function currentName(apiKey: ApiKeyListItem | null): string {
  if (apiKey === null || apiKey.name === null) return ""
  return apiKey.name
}

function currentDraft(apiKey: ApiKeyListItem | null) {
  if (apiKey === null) return unlimitedDraft()
  return draftOf(apiKey.scope)
}

export type ApiKeyEditDialogProps = {
  /** The key being edited; the dialog is open while it is set. */
  apiKey: ApiKeyListItem | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Offers the permissions only an admin may give. */
  isAdmin: boolean
}

/**
 * Changes one of the user's API keys: its name and what it reaches. The key
 * itself and its expiry stay as they are.
 */
export function ApiKeyEditDialog({
  apiKey,
  open,
  onOpenChange,
  isAdmin,
}: ApiKeyEditDialogProps) {
  const updateApiKey = useApiKeyUpdate()
  const form = useDialogForm(open, { name: "" }, { name: currentName(apiKey) })
  const name = form.values.name.trim()
  const [draft, setDraft] = useState(() => currentDraft(apiKey))

  // Every opening starts from the key's current scope.
  useEffect(() => {
    if (open) setDraft(currentDraft(apiKey))
  }, [open, apiKey])

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (apiKey === null) return
    await updateApiKey.mutateAsync({
      id: apiKey.id,
      name,
      scope: scopeOfDraft(draft),
    })
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Editar API key"
      description="Cambia su nombre o lo que alcanza. La clave y su caducidad no cambian; el alcance nuevo vale desde la siguiente petición."
      onSubmit={handleSubmit}
      isPending={updateApiKey.isPending}
      submitDisabled={name === "" || name.length > MAX_NAME_LENGTH}
      submitLabel="Guardar"
      form={form}
      fields={fields}
      className="sm:max-w-3xl"
    >
      <ApiKeyScopeFields draft={draft} onChange={setDraft} isAdmin={isAdmin} />
    </FormDialog>
  )
}
