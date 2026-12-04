import type { McpServer } from "@modelcontextprotocol/server"
import type { KeyPermission } from "#shared/api-keys/scope"

// Which tools a limited API key may use. The documentation tools
// (`repositories`, `index`, `search`, `read`, `entity`, `skills`, `skill`)
// need nothing; every other tool is listed here, so a tool missing from the
// table is never served to a limited key.

export const TOOL_PERMISSIONS: Readonly<Record<string, KeyPermission>> = {
  my_repositories: "repositories:manage",
  add_repository: "repositories:manage",
  update_repository: "repositories:manage",
  sync: "repositories:manage",
  list_files: "content:edit",
  read_files: "content:edit",
  commit_files: "content:edit",
  notices: "notices:read",
  notices_sent: "notices:read",
  notify: "notices:send",
  notice_reply: "notices:send",
  notice_withdraw: "notices:send",
  secrets: "secrets:use",
  request: "secrets:use",
  ssh_servers: "ssh:run",
  ssh_credentials: "ssh:run",
  ssh: "ssh:run",
  ssh_save_server: "ssh:manage",
  ssh_delete_server: "ssh:manage",
  ssh_save_group: "ssh:manage",
  ssh_delete_group: "ssh:manage",
  apis: "apis:call",
  api_operations: "apis:call",
  api_operation: "apis:call",
  api_call: "apis:call",
  api_upload: "apis:call",
  api_save: "apis:manage",
  api_document: "apis:manage",
  api_delete: "apis:manage",
  mcp_servers: "mcp:call",
  mcp_tools: "mcp:call",
  mcp_call: "mcp:call",
  mcp_config: "mcp:configure",
  mcp_save_config: "mcp:configure",
}

/** The tools every key may use: reading the documentation. */
export const DOCUMENTATION_TOOLS = [
  "repositories",
  "index",
  "search",
  "read",
  "entity",
  "skills",
  "skill",
]

/** Whether a request allowed what `allows` says may use the tool `name`. */
export function toolAllowed(
  name: string,
  allows: (permission: KeyPermission) => boolean
): boolean {
  if (DOCUMENTATION_TOOLS.includes(name)) return true
  const permission = TOOL_PERMISSIONS[name]
  if (permission === undefined) return false
  return allows(permission)
}

/**
 * Registers on `server` from now on only the tools `allows` grants, in one
 * place so no tool can be left out; the others are not served at all, so
 * `tools/list` doesn't show them and calling one is an unknown tool. Through
 * `Reflect`, which keeps `registerTool`'s declared types for the
 * registrations.
 */
export function keepGrantedTools(
  server: McpServer,
  allows: (permission: KeyPermission) => boolean
): void {
  const register: unknown = Reflect.get(server, "registerTool")
  if (typeof register !== "function") {
    throw new Error("The MCP server has no registerTool")
  }
  Reflect.set(server, "registerTool", (name: unknown, ...rest: unknown[]) => {
    if (typeof name !== "string" || !toolAllowed(name, allows)) return
    return Reflect.apply(register, server, [name, ...rest])
  })
}
