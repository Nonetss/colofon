import { type SyntheticEvent, useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { CheckboxRow } from "@/components/shared/form/choice/checkbox-row"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { FormField } from "@/components/shared/form/field/field-label"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/components/shared/form/field/form-parts"
import { SearchInput } from "@/components/shared/form/search/search-input"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  SharingField,
  sameOrganizations,
} from "@/features/profile/organizations"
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
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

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

/** `mac2` before `mac10`: names compared with their numbers as numbers. */
const naturalOrder = new Intl.Collator("es", { numeric: true })

type PickerServer = { id: string; name: string; host: string; port: number }

/** The servers whose name or host holds `query`, in natural order. */
function matching(servers: PickerServer[], query: string): PickerServer[] {
  const needle = query.trim().toLowerCase()
  const found = servers.filter(
    (server) =>
      needle === "" ||
      server.name.toLowerCase().includes(needle) ||
      server.host.toLowerCase().includes(needle)
  )
  return found.toSorted((a, b) => naturalOrder.compare(a.name, b.name))
}

function withAll(ids: string[], added: string[]): string[] {
  return [...new Set([...ids, ...added])]
}

function withoutAll(ids: string[], removed: string[]): string[] {
  const gone = new Set(removed)
  return ids.filter((id) => !gone.has(id))
}

function selectedLabel(selected: number, total: number): string {
  return `${selected} de ${total} en el grupo`
}

/**
 * The user's servers to put in the group: a search over names and hosts, a
 * count of the ones picked, buttons to pick or drop every server the search
 * shows, and the list in a box of its own height, so a long list doesn't
 * push the rest of the form away.
 */
function ServersPicker({
  value,
  onChange,
}: {
  value: string[]
  onChange: (serverIds: string[]) => void
}) {
  const list = useSshServersList()
  const [query, setQuery] = useState("")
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
  const shown = matching(servers, query)
  const shownIds = shown.map((server) => server.id)
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 @xl:flex-row @xl:items-center">
        <SearchInput
          label="Buscar servidores"
          value={query}
          onValueChange={setQuery}
          placeholder="Buscar por nombre o host"
          className="@xl:flex-1"
        />
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={shown.length === 0}
            onClick={() => onChange(withAll(value, shownIds))}
          >
            Marcar {shown.length}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={value.length === 0}
            onClick={() => onChange(withoutAll(value, shownIds))}
          >
            Quitar
          </Button>
        </div>
      </div>
      <Text as="p" variant="meta" tone="muted">
        {selectedLabel(value.length, servers.length)}
      </Text>
      <div className="max-h-72 overflow-y-auto rounded-md border p-1">
        {shown.length === 0 && (
          <Text as="p" variant="meta" tone="muted" className="p-2">
            Ningún servidor coincide con «{query.trim()}».
          </Text>
        )}
        <ul
          aria-label="Servidores del grupo"
          className="grid gap-x-2 @xl:grid-cols-2"
        >
          {shown.map((server) => (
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
      </div>
    </div>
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
