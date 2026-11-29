import { textVariants } from "@/components/shared/brand/typography"
import { FormField } from "@/components/shared/form/field/field-label"
import { Input } from "@/components/ui/input"

interface RepositoryUrlFieldProps {
  id: string
  value: string
  onChange: (url: string) => void
  hint: string
  placeholder: string
  required: boolean
}

/** The git URL of an external repository. */
export function RepositoryUrlField({
  id,
  value,
  onChange,
  hint,
  placeholder,
  required,
}: RepositoryUrlFieldProps) {
  return (
    <FormField label="URL del repositorio git" htmlFor={id} hint={hint}>
      <Input
        id={id}
        type="url"
        required={required}
        placeholder={placeholder}
        className={textVariants({ role: "data" })}
        autoComplete="off"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </FormField>
  )
}
