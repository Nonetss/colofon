import { Text } from "@/components/shared/brand/typography"
import { PageHero } from "@/components/shared/layout/page-hero"
import { SectionHeading } from "@/components/shared/layout/section-heading"
import { McpConfigEditor } from "@/features/profile/mcp-servers/components/mcp-config-editor"
import { McpServerCard } from "@/features/profile/mcp-servers/components/mcp-server-card"
import {
  useMcpConfig,
  useMcpServersList,
  useMcpServersStatus,
} from "@/features/profile/mcp-servers/hooks/use-mcp-servers"

interface Notice {
  text: string
  tone: "muted" | "destructive"
}

function statusNotice(
  isPending: boolean,
  isError: boolean,
  enabled: boolean
): Notice | null {
  if (isPending) return { text: "Cargando...", tone: "muted" }
  if (isError)
    return {
      text: "No se pudo saber si los servidores MCP están activados.",
      tone: "destructive",
    }
  if (!enabled)
    return {
      text: "El ejecutor de MCP no está configurado en este servidor (faltan MCP_RUNNER_URL y MCP_RUNNER_TOKEN).",
      tone: "muted",
    }
  return null
}

function listNotice(
  isPending: boolean,
  isError: boolean,
  count: number
): Notice | null {
  if (isPending) return { text: "Cargando servidores...", tone: "muted" }
  if (isError)
    return {
      text: "No se pudieron cargar los servidores.",
      tone: "destructive",
    }
  if (count === 0)
    return {
      text: "Aún no tienes ninguno: añádelo en la configuración de arriba.",
      tone: "muted",
    }
  return null
}

function NoticeText({ notice }: { notice: Notice }) {
  return (
    <Text as="p" variant="compact" tone={notice.tone}>
      {notice.text}
    </Text>
  )
}

/**
 * The admin's hosted MCP servers: the JSON that installs them, as in VS Code
 * or Cursor, and each one's state in the runner, refreshed while the page is
 * open. Agents use them through the site's MCP (`mcp_servers`, `mcp_tools`,
 * `mcp_call`) without installing anything.
 */
export function ProfileMcpServersContent() {
  const status = useMcpServersStatus()
  const enabled = status.data?.enabled === true
  const config = useMcpConfig(enabled)
  const list = useMcpServersList(enabled)
  const notice = statusNotice(status.isPending, status.isError, enabled)
  const servers = list.data?.servers ?? []
  const serversNotice = listNotice(list.isPending, list.isError, servers.length)

  return (
    <div className="flex flex-col gap-6">
      <PageHero surface="profile-mcp" />

      {notice !== null && <NoticeText notice={notice} />}

      {enabled && (
        <section className="flex flex-col gap-3">
          <SectionHeading as="h2" title="Configuración" />
          {config.isPending && (
            <NoticeText
              notice={{ text: "Cargando la configuración...", tone: "muted" }}
            />
          )}
          {config.isError && (
            <NoticeText
              notice={{
                text: "No se pudo cargar la configuración.",
                tone: "destructive",
              }}
            />
          )}
          {config.data !== undefined && (
            <McpConfigEditor saved={config.data.config} />
          )}
        </section>
      )}

      {enabled && (
        <section className="flex flex-col gap-3">
          <SectionHeading as="h2" title="Servidores" />
          {list.data?.runnerReachable === false && (
            <NoticeText
              notice={{
                text: "El ejecutor de MCP no responde: el estado de los servidores es desconocido.",
                tone: "destructive",
              }}
            />
          )}
          {serversNotice !== null && <NoticeText notice={serversNotice} />}
          {serversNotice === null && (
            <div className="@container">
              <ul className="grid gap-3 @2xl:grid-cols-2 @3xl:grid-cols-3">
                {servers.map((server) => (
                  <li key={server.id} className="flex">
                    <McpServerCard server={server} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
