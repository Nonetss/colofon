import { Text } from "@/components/shared/brand/typography"
import { SegmentedPicker } from "@/components/shared/form/choice/segmented-picker"
import { FormField } from "@/components/shared/form/field/field-label"
import { useMyOrganizationsList } from "@/features/profile/organizations/hooks/use-my-organizations"

interface ShareAccessFieldProps {
  /** The ids of the organizations it is shared with. */
  organizationIds: string[]
  /** The ones among them whose members only read it. */
  readOnlyIds: string[]
  onChange: (readOnlyIds: string[]) => void
  /** What the permission governs, under the label. */
  hint: string
}

type Access = "write" | "read"

const ACCESS_OPTIONS = [
  { value: "write", label: "Leer y editar" },
  { value: "read", label: "Solo leer" },
] as const satisfies readonly { value: Access; label: string }[]

function accessOf(readOnlyIds: string[], id: string): Access {
  if (readOnlyIds.includes(id)) return "read"
  return "write"
}

function withAccess(
  readOnlyIds: string[],
  id: string,
  access: Access
): string[] {
  const others = readOnlyIds.filter((each) => each !== id)
  if (access === "read") return [...others, id]
  return others
}

/** What each organization something is shared with may do with it. */
export function ShareAccessField({
  organizationIds,
  readOnlyIds,
  onChange,
  hint,
}: ShareAccessFieldProps) {
  const organizations = useMyOrganizationsList()
  if (organizations.data === undefined) return null
  const picked = organizations.data.filter((organization) =>
    organizationIds.includes(organization.id)
  )
  if (picked.length === 0) return null

  return (
    <FormField label="Permisos" hint={hint}>
      <ul aria-label="Permiso de cada organización" className="@container">
        {picked.map((organization) => (
          <li
            key={organization.id}
            className="grid items-center gap-1 py-1 @md:grid-cols-[minmax(0,1fr)_16rem] @md:gap-3"
          >
            <Text className="truncate">{organization.name}</Text>
            <SegmentedPicker
              label={`Permiso de ${organization.name}`}
              options={ACCESS_OPTIONS}
              value={accessOf(readOnlyIds, organization.id)}
              onChange={(access) =>
                onChange(withAccess(readOnlyIds, organization.id, access))
              }
              columns={2}
            />
          </li>
        ))}
      </ul>
    </FormField>
  )
}
