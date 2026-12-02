import { type SyntheticEvent, useEffect, useState } from "react"
import type { DialogFieldDescriptor } from "@/components/shared/form/dialog/dialog-fields"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { ApiKeyScopeFields } from "@/features/api-keys/manage/components/api-key-scope-fields"
import { useApiKeyCreate } from "@/features/api-keys/manage/hooks/use-api-keys"
import {
  isLimited,
  scopeOfDraft,
  unlimitedDraft,
} from "@/features/api-keys/manage/model/scope"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

const EXPIRATION_OPTIONS = [
  { value: "30", label: "30 días" },
  { value: "90", label: "90 días" },
  { value: "180", label: "180 días" },
  { value: "365", label: "365 días" },
  { value: "never", label: "Sin caducidad" },
] as const

interface ApiKeyFormValues {
  name: string
  expiresIn: string
}

const emptyValues: ApiKeyFormValues = { name: "", expiresIn: "30" }

const fields: DialogFieldDescriptor<ApiKeyFormValues>[] = [
  {
    kind: "text",
    key: "name",
    label: "Nombre (opcional)",
    placeholder: "Ej. Integración con CRM",
  },
  {
    kind: "select",
    key: "expiresIn",
    label: "Caducidad",
    options: EXPIRATION_OPTIONS.map((option) => ({ ...option })),
  },
]

const DAY_SECONDS = 24 * 60 * 60

/** The chosen expiry in seconds; `null` for "Sin caducidad". */
function expirySeconds(choice: string): number | null {
  const days = Number.parseInt(choice, 10)
  if (choice === "never" || !Number.isFinite(days)) return null
  return days * DAY_SECONDS
}

export type ApiKeyFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /**
   * Called once the create mutation resolves with the freshly generated key.
   * The page uses this to open the "API key created" dialog with the full
   * value, since it will not be retrievable again.
   */
  onCreated?: (fullKey: string) => void
  /** Offers the permissions only an admin may give. */
  isAdmin: boolean
}

export function ApiKeyFormDialog({
  open,
  onOpenChange,
  onCreated,
  isAdmin,
}: ApiKeyFormDialogProps) {
  const createApiKey = useApiKeyCreate()
  const form = useDialogForm(open, emptyValues)
  const [draft, setDraft] = useState(unlimitedDraft)

  // Every opening starts from a key that reaches everything.
  useEffect(() => {
    if (open) setDraft(unlimitedDraft())
  }, [open])

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    const { name, expiresIn } = form.trimmed()
    const scope = scopeOfDraft(draft)
    const created = await createApiKey.mutateAsync({
      name: name || undefined,
      expiresIn: expirySeconds(expiresIn),
      ...limitedScope(scope),
    })
    onOpenChange(false)
    if (created?.key && onCreated) {
      onCreated(created.key)
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Nueva API key"
      description="Genera una nueva clave para acceder a la API."
      onSubmit={handleSubmit}
      isPending={createApiKey.isPending}
      submitLabel="Crear API key"
      form={form}
      fields={fields}
      className="sm:max-w-3xl"
    >
      <ApiKeyScopeFields draft={draft} onChange={setDraft} isAdmin={isAdmin} />
    </FormDialog>
  )
}

/** The scope to send: none for a key that reaches everything. */
function limitedScope(scope: ReturnType<typeof scopeOfDraft>) {
  if (!isLimited(scope)) return {}
  return { scope }
}
