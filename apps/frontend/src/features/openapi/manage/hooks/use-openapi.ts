import { skipToken, useQuery } from "@tanstack/react-query"
import type {
  OpenApiCreateInput,
  OpenApiShareInput,
  OpenApiUpdateInput,
} from "@/features/openapi/manage/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { orpc } from "@/lib/orpc/client"

// The API reads and writes of `/me/apis`. Each API carries its own
// credential, so every write refreshes the one list (and the operations of
// the API it touched).

const everyApiKey = [orpc.v1.openApi.key()]

export function useOpenApisList() {
  return useQuery(orpc.v1.openApi.list.queryOptions())
}

function idInput(apiId: string | null) {
  if (apiId === null) return skipToken
  return { id: apiId }
}

/** One API's operations; idle while none is chosen. */
export function useOpenApiOperations(apiId: string | null) {
  return useQuery(
    orpc.v1.openApi.operations.queryOptions({ input: idInput(apiId) })
  )
}

/** The text of a written document; idle while no API is chosen. */
export function useOpenApiDocument(apiId: string | null) {
  return useQuery(
    orpc.v1.openApi.document.queryOptions({ input: idInput(apiId) })
  )
}

export function useOpenApiCreate() {
  return useOrpcMutation({
    mutationFn: (input: OpenApiCreateInput) =>
      orpc.v1.openApi.create.call(input),
    success: "API dada de alta",
    error: "No se pudo dar de alta la API",
    invalidate: everyApiKey,
  })
}

export function useOpenApiUpdate() {
  return useOrpcMutation({
    mutationFn: (input: OpenApiUpdateInput) =>
      orpc.v1.openApi.update.call(input),
    success: "API guardada",
    error: "No se pudo guardar la API",
    invalidate: everyApiKey,
  })
}

/** Downloads the document again; a failed download comes back on the API. */
export function useOpenApiRefresh() {
  return useOrpcMutation({
    mutationFn: (input: { id: string }) => orpc.v1.openApi.refresh.call(input),
    success: (api) => {
      if (api.fetchError === null) return "Documento actualizado"
      return "No se pudo actualizar el documento: se conserva el anterior"
    },
    error: "No se pudo actualizar el documento",
    invalidate: everyApiKey,
  })
}

// Saved right after the API itself, whose toast already speaks for the
// form; only a failure is reported.
export function useOpenApiShare() {
  return useOrpcMutation({
    mutationFn: (input: OpenApiShareInput) => orpc.v1.openApi.share.call(input),
    error: "No se pudo cambiar con quién compartes la API",
    invalidate: everyApiKey,
  })
}

export function useOpenApiDelete() {
  return useOrpcMutation({
    mutationFn: (input: { id: string }) => orpc.v1.openApi.delete.call(input),
    success: "API eliminada",
    error: "No se pudo eliminar la API",
    invalidate: everyApiKey,
  })
}
