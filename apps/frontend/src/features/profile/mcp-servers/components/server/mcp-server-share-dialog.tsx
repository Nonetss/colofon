import { type SyntheticEvent, useState } from "react"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { useMcpServerShare } from "@/features/profile/mcp-servers/hooks/use-mcp-servers"
import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import { SharingField } from "@/features/profile/organizations"

/**
 * The organizations one hosted server is shared with. Mounted per server
 * (`key`), so it starts from that server's shares every time it opens.
 */
export function McpServerShareDialog({
  open,
  onOpenChange,
  server,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  server: McpServerItem
}) {
  const [organizationIds, setOrganizationIds] = useState(() =>
    server.organizations.map((organization) => organization.id)
  )
  const share = useMcpServerShare()

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    try {
      await share.mutateAsync({ id: server.id, organizationIds })
      onOpenChange(false)
    } catch {
      // The mutation already toasted the error; the dialog stays open.
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Compartir ${server.name}`}
      description="Sus miembros lo usan desde su agente con tu configuración y tus credenciales, sin verlas, mientras sigas en la organización y seas administrador."
      onSubmit={handleSubmit}
      isPending={share.isPending}
      submitLabel="Guardar"
    >
      <SharingField
        value={organizationIds}
        onChange={setOrganizationIds}
        hint="Sus agentes lo nombran como <organización>/<nombre>. Lo que hagan con él se hace con tus credenciales."
        emptyText="No perteneces a ninguna organización, así que solo tus agentes lo usan."
      />
    </FormDialog>
  )
}
