import { Text } from "@/components/shared/brand/typography"
import { QueryState } from "@/components/shared/feedback/query-state"
import { StateCard } from "@/components/shared/feedback/state-card"
import { PageHero } from "@/components/shared/layout/page-hero"
import { PageShell } from "@/components/shared/layout/page-shell"
import { SectionHeading } from "@/components/shared/layout/section-heading"
import { McpConfigEditor } from "@/features/profile/mcp-servers/components/mcp-config-editor"
import { McpServerCard } from "@/features/profile/mcp-servers/components/mcp-server-card"
import {
  useMcpConfig,
  useMcpServersList,
  useMcpServersStatus,
} from "@/features/profile/mcp-servers/hooks/use-mcp-servers"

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

  return (
    <PageShell>
      <div className="flex flex-col gap-6">
        <PageHero surface="profile-mcp-servers" />

        <QueryState
          query={status}
          loading="Cargando..."
          error={{
            title: "No se pudo saber si los servidores MCP están activados.",
          }}
        >
          {(read) => {
            if (!read.enabled) {
              return (
                <StateCard title="El ejecutor de MCP no está configurado en este servidor (faltan MCP_RUNNER_URL y MCP_RUNNER_TOKEN)." />
              )
            }
            return (
              <>
                <section className="flex flex-col gap-3">
                  <SectionHeading as="h2" title="Configuración" />
                  <QueryState
                    query={config}
                    loading="Cargando la configuración..."
                    error={{ title: "No se pudo cargar la configuración." }}
                  >
                    {(saved) => <McpConfigEditor saved={saved.config} />}
                  </QueryState>
                </section>

                <section className="flex flex-col gap-3">
                  <SectionHeading as="h2" title="Servidores" />
                  {list.data?.runnerReachable === false && (
                    <Text as="p" variant="compact" tone="destructive">
                      El ejecutor de MCP no responde: el estado de los
                      servidores es desconocido.
                    </Text>
                  )}
                  <QueryState
                    query={list}
                    loading="Cargando servidores..."
                    error={{ title: "No se pudieron cargar los servidores." }}
                    isEmpty={({ servers }) => servers.length === 0}
                    empty={{
                      title:
                        "Aún no tienes ninguno: añádelo en la configuración de arriba.",
                    }}
                  >
                    {({ servers }) => (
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
                  </QueryState>
                </section>
              </>
            )
          }}
        </QueryState>
      </div>
    </PageShell>
  )
}
