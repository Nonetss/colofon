import type { McpServerItem } from "@/features/profile/mcp-servers/model/types"
import type { SearchTexts } from "@/lib/search/text-search"

export function mcpServerTexts(server: McpServerItem): SearchTexts {
  return [
    server.name,
    server.command,
    ...server.organizations.map((organization) => organization.name),
  ]
}
