import { skipToken, useInfiniteQuery, useQuery } from "@tanstack/react-query"
import type {
  SshCredentialCreateInput,
  SshCredentialShareInput,
  SshCredentialUpdateInput,
  SshGroupCreateInput,
  SshGroupShareInput,
  SshGroupUpdateInput,
  SshServerCreateInput,
  SshServerUpdateInput,
} from "@/features/ssh/manage/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { orpc } from "@/lib/orpc/client"

// The SSH reads and writes of `/me/ssh`. The three lists depend on each
// other (a credential lists the servers using it, a server its credential
// and groups, a group its servers), so every write refreshes all three.

const credentialsKey = orpc.v1.sshCredential.key()
const serversKey = orpc.v1.sshServer.key()
const groupsKey = orpc.v1.sshGroup.key()
const everySshKey = [credentialsKey, serversKey, groupsKey]

const USAGE_PAGE_SIZE = 20

export function useSshCredentialsList() {
  return useQuery(orpc.v1.sshCredential.list.queryOptions())
}

export function useSshServersList() {
  return useQuery(orpc.v1.sshServer.list.queryOptions())
}

export function useSshGroupsList() {
  return useQuery(orpc.v1.sshGroup.list.queryOptions())
}

export function useSshCredentialCreate() {
  return useOrpcMutation({
    mutationFn: (input: SshCredentialCreateInput) =>
      orpc.v1.sshCredential.create.call(input),
    success: "Credencial creada",
    error: "No se pudo crear la credencial",
    invalidate: everySshKey,
  })
}

export function useSshCredentialUpdate() {
  return useOrpcMutation({
    mutationFn: (input: SshCredentialUpdateInput) =>
      orpc.v1.sshCredential.update.call(input),
    success: "Credencial guardada",
    error: "No se pudo guardar la credencial",
    invalidate: everySshKey,
  })
}

// Saved right after the credential itself, whose toast already speaks for
// the form; only a failure is reported.
export function useSshCredentialShare() {
  return useOrpcMutation({
    mutationFn: (input: SshCredentialShareInput) =>
      orpc.v1.sshCredential.share.call(input),
    error: "No se pudo cambiar con quién compartes la credencial",
    invalidate: everySshKey,
  })
}

export function useSshCredentialDelete() {
  return useOrpcMutation({
    mutationFn: (input: { id: string }) =>
      orpc.v1.sshCredential.delete.call(input),
    success: "Credencial eliminada",
    error: "No se pudo eliminar la credencial",
    invalidate: everySshKey,
  })
}

export function useSshServerCreate() {
  return useOrpcMutation({
    mutationFn: (input: SshServerCreateInput) =>
      orpc.v1.sshServer.create.call(input),
    success: "Servidor creado",
    error: "No se pudo crear el servidor",
    invalidate: everySshKey,
  })
}

export function useSshServerUpdate() {
  return useOrpcMutation({
    mutationFn: (input: SshServerUpdateInput) =>
      orpc.v1.sshServer.update.call(input),
    success: "Servidor guardado",
    error: "No se pudo guardar el servidor",
    invalidate: everySshKey,
  })
}

export function useSshServerDelete() {
  return useOrpcMutation({
    mutationFn: (input: { id: string }) => orpc.v1.sshServer.delete.call(input),
    success: "Servidor eliminado",
    error: "No se pudo eliminar el servidor",
    invalidate: everySshKey,
  })
}

/** Reads a host's key to confirm it; stores nothing, so it invalidates nothing. */
export function useSshHostKeyScan() {
  return useOrpcMutation({
    mutationFn: (input: { host: string; port: number }) =>
      orpc.v1.sshServer.scanHostKey.call(input),
    error: "No se pudo leer la clave del servidor",
  })
}

export function useSshGroupCreate() {
  return useOrpcMutation({
    mutationFn: (input: SshGroupCreateInput) =>
      orpc.v1.sshGroup.create.call(input),
    success: "Grupo creado",
    error: "No se pudo crear el grupo",
    invalidate: everySshKey,
  })
}

export function useSshGroupUpdate() {
  return useOrpcMutation({
    mutationFn: (input: SshGroupUpdateInput) =>
      orpc.v1.sshGroup.update.call(input),
    success: "Grupo guardado",
    error: "No se pudo guardar el grupo",
    invalidate: everySshKey,
  })
}

// Saved right after the group itself; only a failure is reported.
export function useSshGroupShare() {
  return useOrpcMutation({
    mutationFn: (input: SshGroupShareInput) =>
      orpc.v1.sshGroup.share.call(input),
    error: "No se pudo cambiar con quién compartes el grupo",
    invalidate: everySshKey,
  })
}

export function useSshGroupDelete() {
  return useOrpcMutation({
    mutationFn: (input: { id: string }) => orpc.v1.sshGroup.delete.call(input),
    success: "Grupo eliminado",
    error: "No se pudo eliminar el grupo",
    invalidate: everySshKey,
  })
}

function usageInput(serverId: string | null) {
  if (serverId === null) return skipToken
  return (cursor: string | null) => ({
    serverId,
    cursor,
    limit: USAGE_PAGE_SIZE,
  })
}

/** One server's recent commands, newest first; idle while none is chosen. */
export function useSshServerUsage(serverId: string | null) {
  return useInfiniteQuery(
    orpc.v1.sshServer.usage.infiniteOptions({
      input: usageInput(serverId),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    })
  )
}
