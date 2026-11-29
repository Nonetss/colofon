import { type skipToken, useQuery } from "@tanstack/react-query"
import type { foldersInput } from "@/features/content-repositories/manage"
import type { MyBranchesSource } from "@/features/profile/repositories/model/repository-form"
import type {
  CreateMyRepositoryInput,
  MyRepositories,
  MyRepository,
  SetMyRepositoryEditingInput,
  ShareMyRepositoryInput,
  UpdateMyRepositoryInput,
} from "@/features/profile/repositories/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { useResourceMutation } from "@/hooks/mutation/use-resource-mutation"
import { orpc } from "@/lib/orpc/client"

const listKey = orpc.v1.content.listMyRepositories.queryKey()
// The reader's sidebar lists the user's repositories too.
const extraInvalidate = [orpc.v1.docs.nav.queryKey()]

export const useMyRepositoriesList = () =>
  useQuery(orpc.v1.content.listMyRepositories.queryOptions())

// Saved right after the repository itself, whose toast already speaks for
// the form; only a failure is reported.
export const useMyRepositoryShare = () =>
  useOrpcMutation({
    mutationFn: (input: ShareMyRepositoryInput) =>
      orpc.v1.content.shareMyRepository.call(input),
    error: "No se pudo cambiar con quién compartes el repositorio",
    invalidate: [listKey, ...extraInvalidate],
  })

// Saved right after the repository too: the lock only travels from a browser
// session, apart from the rest of its fields.
export const useMyRepositoryEditing = () =>
  useOrpcMutation({
    mutationFn: (input: SetMyRepositoryEditingInput) =>
      orpc.v1.content.setMyRepositoryEditing.call(input),
    error: "No se pudo cambiar la edición por MCP del repositorio",
    invalidate: [listKey],
  })

/** The folders that hold a site, read once `input` exists. */
export const useMyRepositoryFolders = (
  input: ReturnType<typeof foldersInput>
) => useQuery(orpc.v1.content.listMyContentFolders.queryOptions({ input }))

/** The remote's branches, read once `source` exists. */
export const useMyRepositoryBranches = (
  source: MyBranchesSource | typeof skipToken
) => useQuery(orpc.v1.content.listMyBranches.queryOptions({ input: source }))

function applyDeleteOptimistic(
  current: MyRepositories | undefined,
  input: { slug: string }
) {
  if (!current) return current
  return current.filter((repository) => repository.slug !== input.slug)
}

export const useMyRepositoryCreate = () =>
  useResourceMutation<CreateMyRepositoryInput, MyRepository, MyRepositories>({
    mutationFn: (input) => orpc.v1.content.createMyRepository.call(input),
    listKey,
    extraInvalidate,
    messages: {
      success: "Repositorio añadido",
      error: "No se pudo añadir el repositorio",
    },
  })

export const useMyRepositoryUpdate = () =>
  useResourceMutation<UpdateMyRepositoryInput, MyRepository, MyRepositories>({
    mutationFn: (input) => orpc.v1.content.updateMyRepository.call(input),
    listKey,
    extraInvalidate,
    messages: {
      success: "Repositorio actualizado",
      error: "No se pudo actualizar el repositorio",
    },
  })

export const useMyRepositoryDelete = () =>
  useResourceMutation<
    { slug: string },
    { id: string; success: boolean },
    MyRepositories
  >({
    mutationFn: (input) => orpc.v1.content.deleteMyRepository.call(input),
    listKey,
    extraInvalidate,
    applyOptimistic: applyDeleteOptimistic,
    messages: {
      success: "Repositorio eliminado",
      error: "No se pudo eliminar el repositorio",
    },
  })

// A failed sync is stored on the repository too, so the list is refetched
// whatever the outcome: useResourceMutation invalidates on settle.
export const useMyRepositorySync = () =>
  useResourceMutation<{ slug: string }, unknown, MyRepositories>({
    mutationFn: (input) => orpc.v1.content.syncRepository.call(input),
    listKey,
    extraInvalidate,
    messages: {
      success: "Repositorio sincronizado",
      error: "No se pudo sincronizar el repositorio",
    },
  })
