import { Text } from "@/components/shared/brand/typography"
import { buttonVariants } from "@/components/ui/button"
import { appSurfaces } from "@/lib/navigation/app-surfaces"

const SKILLS_PATH = appSurfaces["profile-agent-skills"].path

/** What a tab shows with no notices: how they are sent and received. */
export function noticesEmpty(title: string) {
  return {
    title,
    description: (
      <Text as="p" variant="compact" tone="muted">
        Para mandar uno, pídeselo a tu IA conectada al MCP («avisa a la
        organización de que voy a cambiar la red»). Para recibirlos con cada
        mensaje, instala el hook de avisos siguiendo la configuración de tu
        agente.
      </Text>
    ),
    action: (
      <a href={SKILLS_PATH} className={buttonVariants({ variant: "outline" })}>
        Configurar tu agente
      </a>
    ),
  }
}
