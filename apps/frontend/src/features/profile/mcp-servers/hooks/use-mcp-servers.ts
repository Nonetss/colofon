import { skipToken, useQuery } from "@tanstack/react-query"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { orpc } from "@/lib/orpc/client"

/** Every read of the hosted MCP servers: status, configuration and list. */
const mcpServerKey = orpc.v1.mcpServer.key()

/** How often the list asks the runner for the servers' state. */
const STATE_REFRESH_MS = 5_000

export function useMcpServersStatus() {
  return useQuery(orpc.v1.mcpServer.status.queryOptions())
}

/** The JSON configuration; idle until the runner is known to be on. */
export function useMcpConfig(enabled: boolean) {
  return useQuery(orpc.v1.mcpServer.config.queryOptions({ enabled }))
}

/** The servers with their state, refreshed while the page is open. */
export function useMcpServersList(enabled: boolean) {
  return useQuery(
    orpc.v1.mcpServer.list.queryOptions({
      enabled,
      refetchInterval: STATE_REFRESH_MS,
      refetchIntervalInBackground: false,
    })
  )
}

function toolsInput(id: string | null) {
  if (id === null) return skipToken
  return { id }
}

/**
 * The tools one server declares, read once `id` is set. Reading them starts
 * the server, which can take a while, so a failure isn't asked again.
 */
export function useMcpServerTools(id: string | null) {
  return useQuery(
    orpc.v1.mcpServer.tools.queryOptions({
      input: toolsInput(id),
      retry: false,
    })
  )
}

export function useMcpConfigSave() {
  return useOrpcMutation({
    mutationFn: (config: string) =>
      orpc.v1.mcpServer.saveConfig.call({ config }),
    success: "Configuración guardada",
    error: "No se pudo guardar la configuración",
    invalidate: [mcpServerKey],
  })
}

export function useMcpServerShare() {
  return useOrpcMutation({
    mutationFn: (input: { id: string; organizationIds: string[] }) =>
      orpc.v1.mcpServer.share.call(input),
    success: "Compartido actualizado",
    error: "No se pudo cambiar con quién compartes el servidor",
    invalidate: [mcpServerKey],
  })
}

export function useMcpServerRestart() {
  return useOrpcMutation({
    mutationFn: (id: string) => orpc.v1.mcpServer.restart.call({ id }),
    success: "Servidor reiniciado: arrancará en su próximo uso",
    error: "No se pudo reiniciar el servidor",
    invalidate: [mcpServerKey],
  })
}
