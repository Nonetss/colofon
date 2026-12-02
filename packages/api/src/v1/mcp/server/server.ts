import { McpServer } from "@modelcontextprotocol/server"
import { secretsEnabled } from "#lib/crypto/cipher"
import type { KeyPermission } from "#shared/api-keys/scope"
import { instructions } from "#v1/mcp/server/instructions"
import { keepGrantedTools } from "#v1/mcp/server/permissions"
import { registerDocsTools } from "#v1/mcp/server/register/docs"
import { registerEditingTools } from "#v1/mcp/server/register/editing"
import {
  registerHostedAdminTools,
  registerHostedTools,
} from "#v1/mcp/server/register/hosted"
import { registerNoticeTools } from "#v1/mcp/server/register/notices"
import { registerOpenApiTools } from "#v1/mcp/server/register/openapi"
import { registerRepositoryTools } from "#v1/mcp/server/register/repositories"
import { registerSecretTools } from "#v1/mcp/server/register/secrets"
import { registerSshTools } from "#v1/mcp/server/register/ssh"
import { hideQueryErrors } from "#v1/mcp/shared/query-errors"
import type { ToolScope } from "#v1/mcp/shared/scope"
import type { ContentClient, CredentialClient } from "#v1/mcp/tools/content"
import type { EditingClient } from "#v1/mcp/tools/editing"
import type { HostedMcpAccess } from "#v1/mcp/tools/hosted"
import type { NoticeClient } from "#v1/mcp/tools/notices"
import type { OpenApiAccess } from "#v1/mcp/tools/openapi"
import type { SecretsAccess } from "#v1/mcp/tools/secrets"
import type { SshAccess } from "#v1/mcp/tools/ssh"
import { hostedMcpEnabled } from "#v1/mcp-server/runner/client"

// The documentation MCP: one server per request, bound to the caller's client.
// It only declares the tools; what each one does, and its input and output
// schemas, live in `tools/`.

/**
 * What the server is built with: the documentation tools' scope, the
 * caller's secrets, SSH servers and APIs (whose tools are listed only when
 * secrets are on), the
 * content and credential clients of the repository tools, the notice
 * client, and the caller's hosted MCP servers (listed only when the runner is configured).
 */
export type McpScope = ToolScope & {
  /**
   * The kinds of action the request's API key allows; omitted or null for a
   * key that allows them all, or a browser session.
   */
  permissions?: KeyPermission[] | null
  secrets: SecretsAccess
  ssh: SshAccess
  openapi: OpenApiAccess
  content: ContentClient
  editing: EditingClient
  credentials: CredentialClient
  hosted: HostedMcpAccess
  notice: NoticeClient
}

/** The MCP server for one request, its tools reading as that request's user. */
export function createDocsMcpServer(scope: McpScope): McpServer {
  const allows = permissionsOf(scope)
  const server = new McpServer(
    { name: "colofon", version: "1.0.0" },
    {
      instructions: instructions({
        withSecrets: secretsEnabled(),
        withHosted: hostedMcpEnabled(),
        asAdmin: scope.hosted.admin !== undefined,
        allows,
      }),
      // Stateless: there is no session to send `tools/list_changed` on, so
      // the capability is not announced; new tools show on reconnect.
      capabilities: { tools: { listChanged: false } },
    }
  )
  // Before any tool is registered: they cover those registered after them.
  hideQueryErrors(server)
  keepGrantedTools(server, allows)

  registerDocsTools(server, scope)
  registerRepositoryTools(server, scope)
  registerEditingTools(server, scope)
  registerNoticeTools(server, scope)
  if (secretsEnabled()) {
    registerSecretTools(server, scope)
    registerSshTools(server, scope)
    registerOpenApiTools(server, scope)
  }
  if (hostedMcpEnabled()) registerHostedTools(server, scope)
  const { admin } = scope.hosted
  if (hostedMcpEnabled() && admin !== undefined) {
    registerHostedAdminTools(server, admin)
  }

  return server
}

/** What the scope's API key allows, as a check. */
function permissionsOf(
  scope: McpScope
): (permission: KeyPermission) => boolean {
  const { permissions } = scope
  if (permissions === undefined || permissions === null) return () => true
  return (permission) => permissions.includes(permission)
}
