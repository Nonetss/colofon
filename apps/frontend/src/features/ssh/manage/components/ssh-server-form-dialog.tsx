import type { SyntheticEvent } from "react"
import { inlineLinkClass } from "@/components/shared/brand/inline-link"
import { Text, textVariants } from "@/components/shared/brand/typography"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { FormField } from "@/components/shared/form/field/field-label"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/components/shared/form/field/form-parts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  useSshCredentialsList,
  useSshHostKeyScan,
  useSshServerCreate,
  useSshServerUpdate,
} from "@/features/ssh/manage/hooks/use-ssh"
import {
  emptyServerForm,
  portOf,
  type ServerFormValues,
  serverCreateInput,
  serverFormFrom,
  serverFormProblems,
  serverUpdateInput,
} from "@/features/ssh/manage/model/ssh-forms"
import type {
  SshCredentialList,
  SshServerItem,
} from "@/features/ssh/manage/model/types"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"
import { cn } from "@/lib/utils"

type CredentialOption = { value: string; label: string }

/** The user's own credentials, then those shared with them, by reference. */
function credentialOptions(
  list: SshCredentialList | undefined
): CredentialOption[] {
  if (list === undefined) return []
  return [
    ...list.credentials.map((each) => ({
      value: each.id,
      label: `${each.name} · ${each.username}`,
    })),
    ...list.shared.map((each) => ({
      value: each.id,
      label: `${each.reference} · ${each.username} (de ${each.ownerName})`,
    })),
  ]
}

function dialogCopy(server: SshServerItem | null) {
  if (server === null)
    return { title: "Nuevo servidor SSH", submit: "Crear servidor" }
  return { title: `Editar ${server.name}`, submit: "Guardar" }
}

/** Whether `host` and `port` are where `server` already is. */
function isStoredAddress(
  server: SshServerItem | null,
  host: string,
  port: string
): server is SshServerItem {
  if (server === null) return false
  return (
    host.trim().toLowerCase() === server.host && portOf(port) === server.port
  )
}

function CredentialPicker({
  value,
  onChange,
  problem,
  onCreateCredential,
}: {
  value: string
  onChange: (credentialId: string) => void
  problem: string | undefined
  onCreateCredential: () => void
}) {
  const list = useSshCredentialsList()
  const options = credentialOptions(list.data)

  if (list.isPending) {
    return (
      <FormField label="Credencial">
        <Text as="p" variant="meta" tone="muted">
          Cargando tus credenciales...
        </Text>
      </FormField>
    )
  }
  if (options.length === 0) {
    return (
      <FormField label="Credencial">
        <Text as="p" variant="meta" tone="muted">
          Aún no tienes credenciales SSH.{" "}
          <button
            type="button"
            className={inlineLinkClass}
            onClick={onCreateCredential}
          >
            Crea una en la pestaña Credenciales
          </button>{" "}
          antes de dar de alta el servidor.
        </Text>
        <FieldError message={problem} />
      </FormField>
    )
  }
  return (
    <FormField
      label="Credencial"
      htmlFor="ssh-server-credential"
      hint="Una tuya o una que te compartan. Quien use el servidor entra con ella sin verla."
    >
      <Select
        items={options}
        value={value}
        onValueChange={(next) => {
          if (next !== null) onChange(next)
        }}
      >
        <SelectTrigger
          id="ssh-server-credential"
          className={cn("w-full", textVariants({ role: "data" }))}
          aria-invalid={invalid(problem)}
        >
          <SelectValue>
            {options.find((option) => option.value === value)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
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
      <FieldError message={problem} />
    </FormField>
  )
}

/**
 * Creates an SSH server, or edits one when `server` is given. The host key
 * is read from the server (or pasted) and confirmed before saving; a new
 * host or port clears it so it is read again.
 */
export function SshServerFormDialog({
  open,
  onOpenChange,
  server,
  onCreateCredential,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: SshServerItem | null
  /** Takes the user to the credentials tab when they have none. */
  onCreateCredential: () => void
}) {
  const create = useSshServerCreate()
  const update = useSshServerUpdate()
  const scan = useSshHostKeyScan()
  const initial = server === null ? undefined : serverFormFrom(server)
  const form = useDialogForm(open, emptyServerForm(), initial)
  const copy = dialogCopy(server)
  const { values, errors } = form
  const pending = create.isPending || update.isPending

  /** Moves the form to `host`:`port`, keeping the stored key only there. */
  const moveTo = (host: string, port: string) => {
    form.set("host", host)
    form.set("port", port)
    if (isStoredAddress(server, host, port)) {
      form.set("fingerprint", server.hostKeyFingerprint)
      form.set("algorithm", server.hostKeyAlgorithm)
      return
    }
    form.set("fingerprint", "")
    form.set("algorithm", null)
  }

  const readKey = async () => {
    const port = portOf(values.port)
    if (values.host.trim() === "" || port === null) {
      form.setError("host", "Escribe el host y el puerto para leer su clave")
      return
    }
    try {
      const key = await scan.mutateAsync({ host: values.host.trim(), port })
      form.set("fingerprint", key.fingerprint)
      form.set("algorithm", key.algorithm)
    } catch {
      // The mutation already toasted why it couldn't be read.
    }
  }

  const save = () => {
    if (server === null) return create.mutateAsync(serverCreateInput(values))
    return update.mutateAsync(serverUpdateInput(server, values))
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    form.clearErrors()
    const problems = serverFormProblems(values)
    if (problems.name !== undefined) form.setError("name", problems.name)
    if (problems.host !== undefined) form.setError("host", problems.host)
    if (problems.port !== undefined) form.setError("port", problems.port)
    if (problems.fingerprint !== undefined) {
      form.setError("fingerprint", problems.fingerprint)
    }
    if (problems.credentialId !== undefined) {
      form.setError("credentialId", problems.credentialId)
    }
    if (Object.keys(problems).length > 0) return
    try {
      await save()
      onOpenChange(false)
    } catch {
      // The mutation already toasted the error; the dialog stays open.
    }
  }

  return (
    <FormDialog<ServerFormValues>
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description="Tu IA ejecuta comandos en él por el MCP, cada uno en una conexión nueva. Para compartirlo, mételo en un grupo."
      onSubmit={handleSubmit}
      isPending={pending}
      submitLabel={copy.submit}
      className="sm:max-w-2xl"
    >
      <div className="@container space-y-5">
        <FormSection title="Identidad">
          <div className="grid gap-4 @xl:grid-cols-2">
            <FormField label="Nombre" htmlFor="ssh-server-name">
              <Input
                id="ssh-server-name"
                value={values.name}
                onChange={(event) => form.set("name", event.target.value)}
                placeholder="web-1"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.name)}
              />
              <FieldError message={errors.name} />
            </FormField>
            <FormField label="Descripción" htmlFor="ssh-server-description">
              <Input
                id="ssh-server-description"
                value={values.description}
                onChange={(event) =>
                  form.set("description", event.target.value)
                }
                placeholder="Opcional. Para qué es; el agente la lee"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="Dónde está">
          <div className="grid gap-4 @xl:grid-cols-[minmax(0,1fr)_7rem]">
            <FormField label="Host" htmlFor="ssh-server-host">
              <Input
                id="ssh-server-host"
                value={values.host}
                onChange={(event) => moveTo(event.target.value, values.port)}
                placeholder="10.0.0.12 o web-1.acme.lan"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.host)}
              />
              <FieldError message={errors.host} />
            </FormField>
            <FormField label="Puerto" htmlFor="ssh-server-port">
              <Input
                id="ssh-server-port"
                value={values.port}
                onChange={(event) => moveTo(values.host, event.target.value)}
                inputMode="numeric"
                className="font-mono"
                aria-invalid={invalid(errors.port)}
              />
              <FieldError message={errors.port} />
            </FormField>
          </div>
          <FormField
            label="Clave del servidor"
            htmlFor="ssh-server-fingerprint"
            hint="Léela del servidor y compárala con la que conoces, o pega su huella. Si cambia, nadie se conecta hasta que la revises."
          >
            <div className="flex items-center gap-2">
              <Input
                id="ssh-server-fingerprint"
                value={values.fingerprint}
                onChange={(event) => {
                  form.set("fingerprint", event.target.value)
                  form.set("algorithm", null)
                }}
                placeholder="SHA256:…"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.fingerprint)}
              />
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                disabled={scan.isPending}
                onClick={() => void readKey()}
              >
                Leer clave
              </Button>
            </div>
            {values.algorithm !== null && (
              <Text as="p" variant="meta" tone="muted">
                Leída del servidor: {values.algorithm}
              </Text>
            )}
            <FieldError message={errors.fingerprint} />
          </FormField>
        </FormSection>

        <FormSection title="Cómo entra">
          <CredentialPicker
            value={values.credentialId}
            onChange={(next) => form.set("credentialId", next)}
            problem={errors.credentialId}
            onCreateCredential={() => {
              onOpenChange(false)
              onCreateCredential()
            }}
          />
        </FormSection>
      </div>
    </FormDialog>
  )
}
