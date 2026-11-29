import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { authClient, unwrapAuth } from "@/lib/auth/client"

export function useProfileNameUpdate() {
  return useOrpcMutation({
    mutationFn: (input: { name: string }) =>
      unwrapAuth(authClient.updateUser({ name: input.name })),
    success: "Nombre actualizado",
    error: "No se pudo actualizar el nombre",
  })
}

export function useProfilePasswordChange() {
  return useOrpcMutation({
    mutationFn: (input: {
      currentPassword: string
      newPassword: string
      revokeOtherSessions?: boolean
    }) => unwrapAuth(authClient.changePassword(input)),
    success: "Contraseña actualizada",
    error: "No se pudo cambiar la contraseña",
  })
}
