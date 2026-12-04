import {
  keepPreviousData,
  skipToken,
  useInfiniteQuery,
  useQuery,
} from "@tanstack/react-query"
import type { MyOrganizationInput } from "@/features/profile/organizations/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { useDebouncedValue } from "@/hooks/search/use-debounced-value"
import { orpc } from "@/lib/orpc/client"

// A membership change also changes which shared repositories the reader
// lists, the organizations the repository and secret forms offer, and the
// secrets shared with the user.
const invalidate = [
  orpc.v1.myOrganization.key(),
  orpc.v1.docs.nav.key(),
  orpc.v1.content.listMyRepositories.key(),
  orpc.v1.secret.list.key(),
]

export const useMyOrganizationsList = () =>
  useQuery(orpc.v1.myOrganization.list.queryOptions())

function detailInput(id: string | null) {
  if (id === null) return skipToken
  return { id }
}

/** One organization and its members, read once `id` is set. */
export const useMyOrganization = (id: string | null) =>
  useQuery(orpc.v1.myOrganization.get.queryOptions({ input: detailInput(id) }))

export const useOrganizationCreate = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"create">) =>
      orpc.v1.myOrganization.create.call(input),
    success: "Organización creada",
    error: "No se pudo crear la organización",
    invalidate,
  })

export const useOrganizationUpdate = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"update">) =>
      orpc.v1.myOrganization.update.call(input),
    success: "Organización actualizada",
    error: "No se pudo actualizar la organización",
    invalidate,
  })

export const useOrganizationDelete = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"delete">) =>
      orpc.v1.myOrganization.delete.call(input),
    success: "Organización eliminada",
    error: "No se pudo eliminar la organización",
    invalidate,
  })

export const useOrganizationLeave = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"leave">) =>
      orpc.v1.myOrganization.leave.call(input),
    success: "Has salido de la organización",
    error: "No se pudo salir de la organización",
    invalidate,
  })

export const useMemberRoleUpdate = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"updateMemberRole">) =>
      orpc.v1.myOrganization.updateMemberRole.call(input),
    success: "Rol actualizado",
    error: "No se pudo cambiar el rol",
    invalidate,
  })

export const useMemberRemove = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"removeMember">) =>
      orpc.v1.myOrganization.removeMember.call(input),
    success: "Miembro eliminado",
    error: "No se pudo eliminar al miembro",
    invalidate,
  })

export const useMemberAdd = () =>
  useOrpcMutation({
    mutationFn: (input: MyOrganizationInput<"addMember">) =>
      orpc.v1.myOrganization.addMember.call(input),
    success: "Miembro añadido",
    error: "No se pudo añadir al miembro",
    invalidate,
  })

const CANDIDATES_PAGE_SIZE = 25
const MIN_SEARCH_LENGTH = 2

function candidateSearch(search: string): string | undefined {
  const trimmed = search.trim()
  if (trimmed.length < MIN_SEARCH_LENGTH) return undefined
  return trimmed
}

/**
 * The users who can be added to `organizationId`, by name and paged for
 * infinite scroll; a search of 2+ characters narrows them by name or email.
 * Nothing is read until `enabled`.
 */
export function useMemberCandidates(
  organizationId: string,
  search: string,
  enabled: boolean
) {
  const debouncedSearch = useDebouncedValue(search)
  const query = useInfiniteQuery({
    ...orpc.v1.myOrganization.listCandidates.infiniteOptions({
      input: (cursor: string | null) => ({
        organizationId,
        search: candidateSearch(debouncedSearch),
        limit: CANDIDATES_PAGE_SIZE,
        cursor,
      }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    }),
    enabled,
    placeholderData: keepPreviousData,
  })
  return {
    users: query.data?.pages.flatMap((page) => page.users) ?? [],
    isPending: query.isPending,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: query.fetchNextPage,
  }
}
