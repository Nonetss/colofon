import type { SyntheticEvent } from "react"
import { Text } from "@/components/shared/brand/typography"
import { CheckboxRow } from "@/components/shared/form/checkbox-row"
import { FormField } from "@/components/shared/form/field-label"
import { FormDialog } from "@/components/shared/form/form-dialog"
import { Input } from "@/components/ui/input"
import {
  SharingField,
  sameOrganizations,
} from "@/features/profile/organizations"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/features/ssh/manage/components/form-parts"
import {
  useSshGroupCreate,
  useSshGroupShare,
  useSshGroupUpdate,
  useSshServersList,
} from "@/features/ssh/manage/hooks/use-ssh"
import {
  emptyGroupForm,
  type GroupFormValues,
  groupCreateInput,
  groupFormFrom,
  groupFormProblems,
  groupUpdateInput,
} from "@/features/ssh/manage/model/ssh-forms"
import type { SshGroupItem } from "@/features/ssh/manage/model/types"
import { useDialogForm } from "@/hooks/use-dialog-form"

function dialogCopy(group: SshGroupItem | null) {
  if (group === null) return { title: "Nuevo grupo", submit: "Crear grupo" }
  return { title: `Editar ${group.name}`, submit: "Guardar" }
}

function toggled(ids: string[], id: string, checked: boolean): string[] {
  if (checked) return [...ids, id]
  return ids.filter((each) => each !== id)
}

function initialSharing(group: SshGroupItem | null): string[] {
  if (group === null) return []
  return group.organizations.map((each) => each.id)
}

function ServersPicker({
  value,
  onChange,
}: {
  value: string[]
  onChange: (serverIds: string[]) => void
}) {
  const list = useSshServersList()
  const servers = list.data?.servers ?? []

  if (list.isPending) {
    return (
      <Text as="p" variant="meta" tone="muted">
        Cargando tus servidores...
      </Text>
    )
  }
  if (servers.length === 0) {
    return (
      <Text as="p" variant="meta" tone="muted">
        Aún no tienes servidores: créalos en la pestaña Servidores y vuelve a
        añadirlos.
      </Text>
    )
  }
  return (
    <ul aria-label="Servidores del grupo" className="-mx-2">
      {servers.map((server) => (
        <CheckboxRow
          key={server.id}
          id={`ssh-group-server-${server.id}`}
          label={server.name}
          detail={`${server.host}:${server.port}`}
          checked={value.includes(server.id)}
          onCheckedChange={(checked) =>
            onChange(toggled(value, server.id, checked))
          }
        />
      ))}
    </ul>
  )
}

/**
 * Creates a server group, or edits one when `group` is given: its own
 * servers and the organizations it is shared with, the only way servers are
 * shared.
 */
export function SshGroupFormDialog({
  open,
  onOpenChange,
  group,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: SshGroupItem | null
}) {
  const create = useSshGroupCreate()
  const update = useSshGroupUpdate()
  const share = useSshGroupShare()
  const initial = group === null ? undefined : groupFormFrom(group)
  const form = useDialogForm(open, emptyGroupForm(), initial)
  const copy = dialogCopy(group)
  const { values, errors } = form
  const pending = create.isPending || update.isPending || share.isPending

  const save = () => {
    if (group === null) return create.mutateAsync(groupCreateInput(values))
    return update.mutateAsync(groupUpdateInput(group, values))
  }

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    form.clearErrors()
    const problems = groupFormProblems(values)
    if (problems.name !== undefined) {
      form.setError("name", problems.name)
      return
    }
    try {
      const saved = await save()
      if (!sameOrganizations(initialSharing(group), values.organizationIds)) {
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
    <FormDialog<GroupFormValues>
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description="Compartir un grupo deja a los agentes de una organización ejecutar comandos en todos sus servidores, también en los que añadas después."
      onSubmit={handleSubmit}
      isPending={pending}
      submitLabel={copy.submit}
      className="sm:max-w-2xl"
    >
      <div className="@container space-y-5">
        <FormSection title="Identidad">
          <div className="grid gap-4 @xl:grid-cols-2">
            <FormField label="Nombre" htmlFor="ssh-group-name">
              <Input
                id="ssh-group-name"
                value={values.name}
                onChange={(event) => form.set("name", event.target.value)}
                placeholder="produccion"
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={invalid(errors.name)}
              />
              <FieldError message={errors.name} />
            </FormField>
            <FormField label="Descripción" htmlFor="ssh-group-description">
              <Input
                id="ssh-group-description"
                value={values.description}
                onChange={(event) =>
                  form.set("description", event.target.value)
                }
                placeholder="Opcional"
              />
            </FormField>
          </div>
        </FormSection>

        <FormSection title="Servidores">
          <ServersPicker
            value={values.serverIds}
            onChange={(next) => form.set("serverIds", next)}
          />
        </FormSection>

        <FormSection title="Compartir">
          <SharingField
            value={values.organizationIds}
            onChange={(next) => form.set("organizationIds", next)}
            hint="Los agentes de sus miembros ejecutan comandos en sus servidores como <organización>/<grupo>/<servidor>, con la credencial de cada uno y sin verla, mientras sigas en la organización."
            emptyText="No perteneces a ninguna organización, así que solo tus agentes usan sus servidores."
          />
        </FormSection>
      </div>
    </FormDialog>
  )
}
