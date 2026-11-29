import { textVariants } from "@/components/shared/brand/typography"
import { FormField } from "@/components/shared/form/field/field-label"
import { Input } from "@/components/ui/input"

interface RepositoryIdentityFieldsProps {
  /** Prefix of the inputs' ids, one per form. */
  idPrefix: string
  name: string
  slug: string
  /** An existing repository's slug is fixed, so it has no field. */
  editing: boolean
  slugHint: string
  onNameChange: (name: string) => void
  onSlugChange: (slug: string) => void
}

/** A repository's name and, while it is being created, its slug. */
export function RepositoryIdentityFields({
  idPrefix,
  name,
  slug,
  editing,
  slugHint,
  onNameChange,
  onSlugChange,
}: RepositoryIdentityFieldsProps) {
  return (
    <>
      <FormField label="Nombre" htmlFor={`${idPrefix}-name`}>
        <Input
          id={`${idPrefix}-name`}
          required
          maxLength={100}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
        />
      </FormField>
      {!editing && (
        <FormField label="Slug" htmlFor={`${idPrefix}-slug`} hint={slugHint}>
          <Input
            id={`${idPrefix}-slug`}
            required
            maxLength={63}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            className={textVariants({ role: "data" })}
            value={slug}
            onChange={(e) => onSlugChange(e.target.value)}
          />
        </FormField>
      )}
    </>
  )
}
