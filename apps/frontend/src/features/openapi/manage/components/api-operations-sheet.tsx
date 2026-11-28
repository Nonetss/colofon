import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { SearchInput } from "@/components/shared/form/search-input"
import { Badge } from "@/components/ui/badge"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { useOpenApiOperations } from "@/features/openapi/manage/hooks/use-openapi"
import { filterOperations } from "@/features/openapi/manage/model/operations-filter"
import type { OpenApiOperation } from "@/features/openapi/manage/model/types"
import { useOnOpen } from "@/hooks/use-on-open"

/** The API the sheet shows: own or shared, it only needs these. */
export type OperationsTarget = { id: string; name: string }

function OperationRow({ operation }: { operation: OpenApiOperation }) {
  return (
    <li className="flex flex-col gap-1 py-3">
      <span className="flex min-w-0 items-center gap-2">
        <Badge variant="outline" className="shrink-0 font-mono">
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
        {operation.tags.length > 0 && (
          <Text variant="meta-sm" tone="muted">
            {operation.tags.join(", ")}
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
      <ul className="divide-y">
        {shown.map((operation) => (
          <OperationRow key={operation.id} operation={operation} />
        ))}
      </ul>
    </div>
  )
}

/** An API's operations as its document declares them, filterable by text. */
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
