import { Text } from "@/components/shared/brand/typography"
import { CheckboxRow } from "@/components/shared/form/choice/checkbox-row"
import { FormField } from "@/components/shared/form/field/field-label"
import {
  type KeyPermission,
  permissionGroupsFor,
  type ScopeDraft,
  toggled,
} from "@/features/api-keys/manage/model/scope"
import { useMyOrganizationsList } from "@/features/profile/organizations"

export type ApiKeyScopeFieldsProps = {
  draft: ScopeDraft
  onChange: (draft: ScopeDraft) => void
  /** Shows the permissions only an admin may give. */
  isAdmin: boolean
}

/** The organizations a key reaches: all of them, or the ones picked. */
function OrganizationsField({
  draft,
  onChange,
}: Pick<ApiKeyScopeFieldsProps, "draft" | "onChange">) {
  const organizations = useMyOrganizationsList()

  return (
    <FormField
      label="Organizaciones"
      hint="Lo que te compartan por otras organizaciones no lo verá esta clave."
    >
      <ul aria-label="Organizaciones a las que llega" className="-mx-2">
        <CheckboxRow
          id="scope-all-organizations"
          label="Todas mis organizaciones"
          note="También las que se sumen más adelante"
          emphasis
          checked={draft.allOrganizations}
          onCheckedChange={(checked) =>
            onChange({ ...draft, allOrganizations: checked })
          }
        />
        {!draft.allOrganizations &&
          organizations.data?.map((organization) => (
            <CheckboxRow
              key={organization.id}
              id={`scope-${organization.id}`}
              label={organization.name}
              detail={`/${organization.slug}`}
              checked={draft.organizationIds.includes(organization.id)}
              onCheckedChange={(checked) =>
                onChange({
                  ...draft,
                  organizationIds: toggled(
                    draft.organizationIds,
                    organization.id,
                    checked
                  ),
                })
              }
            />
          ))}
      </ul>
      {organizations.isError && (
        <Text as="p" variant="meta" tone="destructive">
          No se pudieron cargar tus organizaciones.
        </Text>
      )}
    </FormField>
  )
}

function personalNote(draft: ScopeDraft): string {
  if (!draft.allOrganizations) {
    return "Una clave limitada a organizaciones actúa solo con lo que ellas pueden"
  }
  return "Tus secretos, servidores, APIs y repositorios, aunque no los compartas con ninguna organización"
}

/** The kinds of action a key may take, by area. */
function PermissionsField({
  draft,
  onChange,
  isAdmin,
}: ApiKeyScopeFieldsProps) {
  const toggle = (permission: KeyPermission, checked: boolean) =>
    onChange({
      ...draft,
      permissions: toggled(draft.permissions, permission, checked),
    })

  return (
    <FormField
      label="Permisos"
      hint="Leer la documentación está siempre permitido. Lo que no marques no aparecerá entre las herramientas de su agente."
    >
      <ul aria-label="Permisos de la clave" className="-mx-2">
        <CheckboxRow
          id="scope-all-permissions"
          label="Todos los permisos"
          emphasis
          checked={draft.allPermissions}
          onCheckedChange={(checked) =>
            onChange({ ...draft, allPermissions: checked })
          }
        />
      </ul>
      {!draft.allPermissions && (
        <div className="grid gap-x-6 gap-y-4 @lg:grid-cols-2 @2xl:grid-cols-3">
          {permissionGroupsFor(isAdmin).map((group) => (
            <div key={group.area} className="space-y-1">
              <Text as="p" variant="label" tone="muted">
                {group.area}
              </Text>
              <ul aria-label={group.area} className="-mx-2">
                {group.options.map((option) => (
                  <CheckboxRow
                    key={option.id}
                    id={`scope-${option.id}`}
                    label={option.label}
                    checked={draft.permissions.includes(option.id)}
                    onCheckedChange={(checked) => toggle(option.id, checked)}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </FormField>
  )
}

/**
 * What an API key reaches: some of the user's organizations or all of them,
 * their own resources or not, and some kinds of action or all of them.
 */
export function ApiKeyScopeFields({
  draft,
  onChange,
  isAdmin,
}: ApiKeyScopeFieldsProps) {
  return (
    <div className="@container space-y-5">
      <div className="grid gap-5 @2xl:grid-cols-2">
        <OrganizationsField draft={draft} onChange={onChange} />
        <FormField label="Mis recursos">
          <ul aria-label="Recursos propios" className="-mx-2">
            <CheckboxRow
              id="scope-personal"
              label="Incluir mis recursos personales"
              note={personalNote(draft)}
              disabled={!draft.allOrganizations}
              checked={draft.allOrganizations && draft.personal}
              onCheckedChange={(checked) =>
                onChange({ ...draft, personal: checked })
              }
            />
          </ul>
        </FormField>
      </div>
      <PermissionsField draft={draft} onChange={onChange} isAdmin={isAdmin} />
    </div>
  )
}
