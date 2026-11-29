import type { SyntheticEvent } from "react"
import { textVariants } from "@/components/shared/brand/typography"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { FormField } from "@/components/shared/form/field/field-label"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/components/shared/form/field/form-parts"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  SharingField,
  sameOrganizations,
} from "@/features/profile/organizations"
import {
  useSshCredentialCreate,
  useSshCredentialShare,
  useSshCredentialUpdate,
} from "@/features/ssh/manage/hooks/use-ssh"
import {
  type CredentialFormValues,
  type CredentialKind,
  credentialCreateInput,
  credentialFormFrom,
  credentialFormProblems,
  credentialUpdateInput,
  emptyCredentialForm,
} from "@/features/ssh/manage/model/ssh-forms"
import type { SshCredentialItem } from "@/features/ssh/manage/model/types"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"
import { cn } from "@/lib/utils"

const KIND_OPTIONS: { value: CredentialKind; label: string }[] = [
  { value: "password", label: "Contraseña" },
  { value: "key", label: "Clave privada" },
]

function isKind(value: string): value is CredentialKind {
  return value === "password" || value === "key"
}

function dialogCopy(credential: SshCredentialItem | null) {
  if (credential === null)
    return { title: "Nueva credencial SSH", submit: "Crear credencial" }
  return { title: `Editar ${credential.name}`, submit: "Guardar" }
}

/** What an empty password input means while editing: keep the stored one. */
function passwordHint(keeps: boolean): string | undefined {
  if (!keeps) return undefined
  return "Déjala vacía para conservar la contraseña guardada."
}

function keyHint(keeps: boolean): string {
  if (keeps) return "Déjala vacía para conservar la clave guardada."
  return "En formato OpenSSH o PEM, entera, con sus líneas BEGIN y END."
}

function initialSharing(credential: SshCredentialItem | null): string[] {
  if (credential === null) return []
  return credential.organizations.map((each) => each.id)
}

/**
 * Creates an SSH credential, or edits one when `credential` is given. The
 * password, key and passphrase are write-only: on edit they start empty and
 * keep the stored ones unless something is typed.
 */
export function SshCredentialFormDialog({
  open,
  onOpenChange,
  credential,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  credential: SshCredentialItem | null
}) {
  const create = useSshCredentialCreate()
  const update = useSshCredentialUpdate()
  const share = useSshCredentialShare()
  const initial =
    credential === null ? undefined : credentialFormFrom(credential)
  const form = useDialogForm(open, emptyCredentialForm(), initial)
  const pending = create.isPending || update.isPending || share.isPending
  const copy = dialogCopy(credential)
  const { values, errors } = form
  const keepsSecret =
    credential !== null &&
    !credential.unreadable &&
    credential.kind === values.kind

  const save = () => {
    if (credential === null)
      return create.mutateAsync(credentialCreateInput(values))
    return update.mutateAsync(credentialUpdateInput(credential, values))
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    form.clearErrors()
    const problems = credentialFormProblems(credential, values)
    if (problems.name !== undefined) form.setError("name", problems.name)
    if (problems.username !== undefined) {
      form.setError("username", problems.username)
    }
    if (problems.password !== undefined) {
      form.setError("password", problems.password)
    }
    if (problems.privateKey !== undefined) {
      form.setError("privateKey", problems.privateKey)
    }
    if (Object.keys(problems).length > 0) return
    try {
      const saved = await save()
      if (
        !sameOrganizations(initialSharing(credential), values.organizationIds)
      ) {
        await share.mutateAsync({
          id: saved.id,
          organizationIds: values.organizationIds,
        })
      }
      onOpenChange(false)
    } catch {
      // The mutation already toasted the error; the dialog stays open.
    }
  }

  return (
    <FormDialog<CredentialFormValues>
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description="Tu IA entra con ella en los servidores que la usen sin verla nunca: la plataforma abre la conexión y la tacha en la salida."
      onSubmit={handleSubmit}
      isPending={pending}
      submitLabel={copy.submit}
      className="sm:max-w-2xl"
    >
      <div className="@container space-y-5">
        <FormSection title="Identidad">
          <div className="grid gap-4 @xl:grid-cols-2">
            <FormField label="Nombre" htmlFor="ssh-credential-name">
              <Input
                id="ssh-credential-name"
                value={values.name}
                onChange={(event) => form.set("name", event.target.value)}
                placeholder="deploy"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.name)}
              />
              <FieldError message={errors.name} />
            </FormField>
            <FormField label="Descripción" htmlFor="ssh-credential-description">
              <Input
                id="ssh-credential-description"
                value={values.description}
                onChange={(event) =>
                  form.set("description", event.target.value)
                }
                placeholder="Opcional"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="Cómo entra">
          <div className="grid gap-4 @xl:grid-cols-2">
            <FormField label="Usuario" htmlFor="ssh-credential-username">
              <Input
                id="ssh-credential-username"
                value={values.username}
                onChange={(event) => form.set("username", event.target.value)}
                placeholder="deploy"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.username)}
              />
              <FieldError message={errors.username} />
            </FormField>
            <FormField label="Tipo" htmlFor="ssh-credential-kind">
              <Select
                items={KIND_OPTIONS}
                value={values.kind}
                onValueChange={(next) => {
                  if (next !== null && isKind(next)) form.set("kind", next)
                }}
              >
                <SelectTrigger id="ssh-credential-kind" className="w-full">
                  <SelectValue>
                    {
                      KIND_OPTIONS.find(
                        (option) => option.value === values.kind
                      )?.label
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {KIND_OPTIONS.map((option) => (
                    <SelectItem
                      key={option.value}
                      value={option.value}
                      label={option.label}
                    >
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
          </div>

          {values.kind === "password" && (
            <FormField
              label="Contraseña"
              htmlFor="ssh-credential-password"
              hint={passwordHint(keepsSecret)}
            >
              <Input
                id="ssh-credential-password"
                type="password"
                value={values.password}
                onChange={(event) => form.set("password", event.target.value)}
                autoComplete="new-password"
                aria-invalid={invalid(errors.password)}
              />
              <FieldError message={errors.password} />
            </FormField>
          )}

          {values.kind === "key" && (
            <>
              <FormField
                label="Clave privada"
                htmlFor="ssh-credential-key"
                hint={keyHint(keepsSecret)}
              >
                <Textarea
                  id="ssh-credential-key"
                  value={values.privateKey}
                  onChange={(event) =>
                    form.set("privateKey", event.target.value)
                  }
                  placeholder="-----BEGIN OPENSSH PRIVATE KEY-----"
                  rows={6}
                  className={cn(textVariants({ role: "data" }))}
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={invalid(errors.privateKey)}
                />
                <FieldError message={errors.privateKey} />
              </FormField>
              <FormField
                label="Frase de paso"
                htmlFor="ssh-credential-passphrase"
                hint="Solo si la clave está cifrada. Con una clave nueva, vacía significa que no tiene."
              >
                <Input
                  id="ssh-credential-passphrase"
                  type="password"
                  value={values.passphrase}
                  onChange={(event) =>
                    form.set("passphrase", event.target.value)
                  }
                  autoComplete="new-password"
                />
              </FormField>
            </>
          )}
        </FormSection>

        <FormSection title="Compartir">
          <SharingField
            value={values.organizationIds}
            onChange={(next) => form.set("organizationIds", next)}
            hint="Sus miembros pueden elegirla para sus propios servidores sin verla, mientras sigas en la organización. Solo tú la editas."
            emptyText="No perteneces a ninguna organización, así que solo tus servidores la usan."
          />
        </FormSection>
      </div>
    </FormDialog>
  )
}
