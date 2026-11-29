import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SearchInput } from "@/components/shared/form/search/search-input"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useOpenApiOperations } from "@/features/openapi/manage/hooks/use-openapi"
import {
  filterOperations,
  groupOperationsByTag,
  type OperationGroup,
} from "@/features/openapi/manage/model/operations-filter"
import type { OpenApiOperation } from "@/features/openapi/manage/model/types"
import { useOnOpen } from "@/hooks/dialog/use-on-open"

/** The API the sheet shows: own or shared, it only needs these. */
export type OperationsTarget = { id: string; name: string }

/**
 * Each method's color, one palette slot per method as Swagger UI and Scalar
 * tell them apart; DELETE takes the destructive token.
 */
const METHOD_COLORS: Record<OpenApiOperation["method"], string> = {
  GET: "text-chart-6",
  POST: "text-chart-1",
  PUT: "text-chart-5",
  PATCH: "text-chart-2",
  DELETE: "text-destructive",
  HEAD: "text-muted-foreground",
  OPTIONS: "text-muted-foreground",
}

function OperationRow({ operation }: { operation: OpenApiOperation }) {
  return (
    <li className="flex flex-col gap-1 py-3">
      <span className="flex min-w-0 items-center gap-2">
        <Badge
          variant="outline"
          className={`w-16 shrink-0 justify-center font-mono ${METHOD_COLORS[operation.method]}`}
        >
          {operation.method}
        </Badge>
        <Text variant="data" className="min-w-0 break-all">
          {operation.path}
        </Text>
      </span>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5">
        <Text variant="meta-sm" tone="muted" className="font-mono">
          {operation.id}
        </Text>
        {operation.summary !== null && (
          <Text variant="meta-sm" tone="muted">
            {operation.summary}
          </Text>
        )}
        {readsByTag(operation) && (
          <Text variant="meta-sm" tone="muted">
            Cuenta como lectura
          </Text>
        )}
        {operation.deprecated && (
          <Text variant="meta-sm" tone="destructive">
            Obsoleta
          </Text>
        )}
      </div>
    </li>
  )
}

/** Whether a writing method counts as reading, by one of the read tags. */
function readsByTag(operation: OpenApiOperation): boolean {
  if (!operation.reading) return false
  return !["GET", "HEAD", "OPTIONS"].includes(operation.method)
}

const UNTAGGED = "__untagged__"

function groupKey(group: OperationGroup): string {
  if (group.tag === null) return UNTAGGED
  return group.tag
}

function groupTitle(group: OperationGroup): string {
  if (group.tag === null) return "Sin etiqueta"
  return group.tag
}

/** Every group open while filtering, so the matches show; closed otherwise. */
function openGroups(groups: OperationGroup[], query: string): string[] {
  if (query.trim() === "") return []
  return groups.map(groupKey)
}

function OperationGroups({
  operations,
  query,
}: {
  operations: OpenApiOperation[]
  query: string
}) {
  const groups = groupOperationsByTag(operations)
  return (
    <Accordion
      // A new query remounts it, so its groups open or close to match.
      key={query.trim()}
      multiple
      defaultValue={openGroups(groups, query)}
      className="rounded-md border px-3"
    >
      {groups.map((group) => (
        <AccordionItem key={groupKey(group)} value={groupKey(group)}>
          <AccordionTrigger className="py-3 hover:no-underline">
            <span className="flex min-w-0 items-center gap-2">
              <Text variant="title" className="break-all">
                {groupTitle(group)}
              </Text>
              <Text variant="meta-sm" tone="muted" className="tabular-nums">
                {group.operations.length}
              </Text>
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-1">
            <ul className="divide-y border-t">
              {group.operations.map((operation) => (
                <OperationRow key={operation.id} operation={operation} />
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}

function OperationList({
  apiId,
  query,
}: {
  apiId: string | null
  query: string
}) {
  const operations = useOpenApiOperations(apiId)
  if (operations.isPending) {
    return (
      <Text as="p" variant="compact" tone="muted">
        Cargando las operaciones...
      </Text>
    )
  }
  if (operations.isError) {
    return (
      <Text as="p" variant="compact" tone="destructive">
        No se pudieron cargar las operaciones.
      </Text>
    )
  }
  const shown = filterOperations(operations.data.operations, query)
  if (shown.length === 0) {
    return (
      <Text as="p" variant="compact" tone="muted">
        Ninguna operación coincide.
      </Text>
    )
  }
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <OperationGroups operations={shown} query={query} />
    </div>
  )
}

/**
 * An API's operations as its document declares them, grouped by tag and
 * filterable by text.
 */
export function ApiOperationsSheet({
  open,
  onOpenChange,
  api,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  api: OperationsTarget | null
}) {
  const [query, setQuery] = useState("")
  useOnOpen(open, () => setQuery(""))
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>Operaciones de {api?.name}</SheetTitle>
          <SheetDescription>
            Lo que tu IA puede llamar, por su id, según el documento OpenAPI
            guardado.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-4">
          <SearchInput
            value={query}
            onValueChange={setQuery}
            placeholder="Filtrar por id, ruta, resumen o etiqueta"
            label="Filtrar operaciones"
          />
          <OperationList apiId={api?.id ?? null} query={query} />
        </div>
      </SheetContent>
    </Sheet>
  )
}
