import { FormField } from "@/components/shared/form/field/field-label"
import { FieldError, invalid } from "@/components/shared/form/field/form-parts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useOpenApiOperations } from "@/features/openapi/manage/hooks/use-openapi"
import {
  readTagsOf,
  readTagsText,
} from "@/features/openapi/manage/model/openapi-forms"
import type { OpenApiItem } from "@/features/openapi/manage/model/types"

/** The tags the API's operations have, once each, in operation order. */
function documentTags(operations: { tags: string[] }[] | undefined): string[] {
  const tags = new Set<string>()
  for (const operation of operations ?? []) {
    for (const tag of operation.tags) tags.add(tag)
  }
  return [...tags]
}

function apiIdOf(api: OpenApiItem | null): string | null {
  if (api === null) return null
  return api.id
}

function chipVariant(on: boolean) {
  if (on) return "secondary"
  return "outline"
}

function toggled(tags: string[], tag: string): string[] {
  if (tags.includes(tag)) return tags.filter((each) => each !== tag)
  return [...tags, tag]
}

/**
 * The tags whose operations count as reading whatever their method, as a
 * comma-separated input. Editing an API, its document's tags are offered
 * as chips that add or remove one; a new API has no document yet, so the
 * server checks what is typed.
 */
export function ApiReadTagsField({
  api,
  value,
  onChange,
  problem,
}: {
  api: OpenApiItem | null
  value: string
  onChange: (value: string) => void
  problem: string | undefined
}) {
  const operations = useOpenApiOperations(apiIdOf(api))
  const available = documentTags(operations.data?.operations)
  const chosen = readTagsOf(value)

  return (
    <FormField
      label="Etiquetas de lectura"
      htmlFor="api-read-tags"
      hint="Opcional. Sus operaciones cuentan como lectura aunque sean POST, así que se pueden llamar sin permitir escritura. Elige solo etiquetas que no cambien nada."
    >
      <Input
        id="api-read-tags"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="read"
        className="font-mono"
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid(problem)}
      />
      {available.length > 0 && (
        <fieldset
          aria-label="Etiquetas del documento"
          className="flex flex-wrap gap-1"
        >
          {available.map((tag) => {
            const on = chosen.includes(tag)
            return (
              <Button
                key={tag}
                type="button"
                size="xs"
                variant={chipVariant(on)}
                aria-pressed={on}
                className="font-mono"
                onClick={() => onChange(readTagsText(toggled(chosen, tag)))}
              >
                {tag}
              </Button>
            )
          })}
        </fieldset>
      )}
      <FieldError message={problem} />
    </FormField>
  )
}
