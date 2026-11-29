import { textVariants } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { McpConfigEditor } from "@/features/profile/mcp-servers/components/config/mcp-config-editor"
import { useMcpConfig } from "@/features/profile/mcp-servers/hooks/use-mcp-servers"

/**
 * The JSON that installs the admin's servers, in VS Code's or Cursor's
 * format, read when the sheet opens; a save that goes through closes it.
 */
export function McpConfigSheet({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const config = useMcpConfig(open)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-3xl">
        <SheetHeader>
          <SheetTitle className={textVariants({ role: "display" })}>
            Configuración
          </SheetTitle>
          <SheetDescription className={textVariants({ role: "compact" })}>
            Tus servidores MCP en JSON, como en VS Code o Cursor.
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-6">
          <QueryState
            query={config}
            loading="Cargando la configuración..."
            error={{ title: "No se pudo cargar la configuración." }}
          >
            {(saved) => (
              <McpConfigEditor
                saved={saved.config}
                onSaved={() => onOpenChange(false)}
              />
            )}
          </QueryState>
        </div>
      </SheetContent>
    </Sheet>
  )
}
