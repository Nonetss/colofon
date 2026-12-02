import { type ChangeEvent, useRef } from "react"
import { textVariants } from "@/components/shared/brand/typography"
import { FormField } from "@/components/shared/form/field/field-label"
import { FieldError, invalid } from "@/components/shared/form/field/form-parts"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useOpenApiDocument } from "@/features/openapi/manage/hooks/use-openapi"
import type { OpenApiItem } from "@/features/openapi/manage/model/types"
import { cn } from "@/lib/utils"

/** The API whose written document the field starts from, if any. */
function storedId(api: OpenApiItem | null): string | null {
  if (api === null || api.specUrl !== null) return null
  return api.id
}

/**
 * A document written on the platform: pasted, typed or loaded from a file.
 * Editing an API that has one shows its text; it is only sent when changed
 * (`value` stays `null` until then).
 */
export function ApiDocumentField({
  api,
  value,
  onChange,
  problem,
}: {
  api: OpenApiItem | null
  value: string | null
  onChange: (value: string) => void
  problem: string | undefined
}) {
  const id = storedId(api)
  const stored = useOpenApiDocument(id)
  const file = useRef<HTMLInputElement>(null)
  const loading = id !== null && stored.isPending

  const shown = () => {
    if (value !== null) return value
    if (stored.data === undefined) return ""
    return stored.data.text
  }

  const placeholder = () => {
    if (loading) return "Cargando el documento…"
    return "openapi: 3.1.0"
  }

  const load = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const chosen = input.files?.[0]
    if (chosen === undefined) return
    onChange(await chosen.text())
    // So choosing the same file again loads it again.
    input.value = ""
  }

  return (
    <FormField
      label="Documento OpenAPI"
      htmlFor="api-document"
      hint="JSON o YAML; OpenAPI 3.0, 3.1 o Swagger 2.0. Como mucho 50 MB."
    >
      <Textarea
        id="api-document"
        value={shown()}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder()}
        disabled={loading}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={invalid(problem)}
        className={cn(
          textVariants({ role: "data" }),
          "field-sizing-fixed h-64 resize-y"
        )}
      />
      <input
        ref={file}
        type="file"
        accept=".json,.yaml,.yml,application/json,application/yaml"
        className="hidden"
        aria-label="Fichero del documento"
        onChange={(event) => void load(event)}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="self-start"
        onClick={() => file.current?.click()}
      >
        Cargar fichero
      </Button>
      {stored.isError && (
        <FieldError message="No se pudo cargar el documento" />
      )}
      <FieldError message={problem} />
    </FormField>
  )
}
