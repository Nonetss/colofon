import { Text } from "@/components/shared/brand/typography"
import { FormField } from "@/components/shared/form/field/field-label"
import { Switch } from "@/components/ui/switch"

interface McpEditingFieldProps {
  /** Ties the switch to its label; unique on the page. */
  id: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** The platform hosts the repository, so `git push` reaches it anyway. */
  hosted: boolean
}

function effectOf(checked: boolean): string {
  if (checked) {
    return "Un agente conectado al MCP puede cambiar sus páginas y subir el commit con la credencial del repositorio."
  }
  return "Nadie puede editarlo por MCP, ni su propietario."
}

/** The repository's lock: whether it can be edited through the MCP. */
export function McpEditingField({
  id,
  checked,
  onCheckedChange,
  hosted,
}: McpEditingFieldProps) {
  return (
    <FormField label="Edición por MCP" hint={effectOf(checked)}>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-2">
        <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
        <Text>Permitir editar desde el MCP</Text>
      </label>
      {hosted && (
        <Text as="p" variant="meta" tone="muted">
          No limita git push: la URL de un repositorio alojado no pide
          credenciales.
        </Text>
      )}
    </FormField>
  )
}
