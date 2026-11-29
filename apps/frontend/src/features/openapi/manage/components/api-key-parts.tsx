import { Text } from "@/components/shared/brand/typography"
import { Hint } from "@/components/shared/feedback/hint"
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
  emptyPart,
  isPartLocation,
  MAX_PARTS,
  PART_LOCATION_OPTIONS,
  type PartFormValues,
} from "@/features/openapi/manage/model/openapi-forms"
import { getIcon } from "@/lib/icons/registry"

const AddIcon = getIcon("actions", "add")
const CloseIcon = getIcon("controls", "close")

/** The grid every row shares: location, name, value, remove. */
const ROW =
  "grid items-center gap-2 grid-cols-[7.5rem_minmax(0,1fr)_2rem] @xl:grid-cols-[8.5rem_minmax(0,1fr)_minmax(0,1fr)_2rem]"

function locationLabel(location: string): string | undefined {
  return PART_LOCATION_OPTIONS.find((option) => option.value === location)
    ?.label
}

function namePlaceholder(location: string): string {
  if (location === "header") return "X-Api-Key"
  return "api_key"
}

function valuePlaceholder(keeps: boolean): string {
  if (keeps) return "•••••• sin cambios"
  return "Valor"
}

/**
 * The rows of a key sent in several headers and query parameters: where
 * each goes, its name and its write-only value. A stored row's value starts
 * empty and keeps the stored one while it stays empty, unless `keeps` is
 * false (a new key, a changed kind or an unreadable one).
 */
export function ApiKeyParts({
  parts,
  onChange,
  keeps,
  problem,
}: {
  parts: PartFormValues[]
  onChange: (parts: PartFormValues[]) => void
  keeps: boolean
  problem: string | undefined
}) {
  const update = (key: string, patch: Partial<PartFormValues>) =>
    onChange(
      parts.map((part) => {
        if (part.key !== key) return part
        return { ...part, ...patch }
      })
    )
  const remove = (key: string) =>
    onChange(parts.filter((part) => part.key !== key))

  return (
    <div className="space-y-2">
      <div className="rounded-lg border">
        <ul className="divide-y">
          {parts.map((part, index) => (
            <li key={part.key} className={`${ROW} px-3 py-2`}>
              <Select
                items={PART_LOCATION_OPTIONS}
                value={part.location}
                onValueChange={(next) => {
                  if (next !== null && isPartLocation(next)) {
                    update(part.key, { location: next })
                  }
                }}
              >
                <SelectTrigger
                  aria-label={`Dónde va la fila ${index + 1}`}
                  className="w-full"
                >
                  <SelectValue>{locationLabel(part.location)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {PART_LOCATION_OPTIONS.map((option) => (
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
              <Input
                aria-label={`Nombre de la fila ${index + 1}`}
                value={part.name}
                onChange={(event) =>
                  update(part.key, { name: event.target.value })
                }
                placeholder={namePlaceholder(part.location)}
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
              />
              <Input
                aria-label={`Valor de la fila ${index + 1}`}
                type="password"
                value={part.value}
                onChange={(event) =>
                  update(part.key, { value: event.target.value })
                }
                placeholder={valuePlaceholder(keeps)}
                autoComplete="new-password"
                className="col-span-2 font-mono @xl:col-span-1"
              />
              <Hint label="Quitar fila">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Quitar la fila ${index + 1}`}
                  disabled={parts.length === 1}
                  onClick={() => remove(part.key)}
                >
                  <CloseIcon className="size-3.5" />
                </Button>
              </Hint>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Text as="p" variant="meta" tone="muted">
          Cada llamada lleva todas. Los valores no se vuelven a mostrar.
        </Text>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={parts.length >= MAX_PARTS}
          onClick={() => onChange([...parts, emptyPart()])}
        >
          <AddIcon className="size-3.5" />
          Añadir
        </Button>
      </div>
      {problem !== undefined && (
        <Text as="p" variant="meta" tone="destructive" role="alert">
          {problem}
        </Text>
      )}
    </div>
  )
}
