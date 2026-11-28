import { z } from "zod"

const id = z.uuid().describe("Id of one of the caller's hosted MCP servers")

export const mcpServerInput = {
  saveConfig: z.object({
    config: z
      .string()
      .max(200_000)
      .describe(
        'The whole configuration as JSON text, in VS Code\'s or Cursor\'s format: {"mcpServers": {"<name>": {"command", "args", "env"}}} (or "servers"). It replaces every server of the caller\'s.'
      ),
  }),
  share: z.object({
    id,
    organizationIds: z
      .array(z.string().min(1))
      .max(100)
      .describe(
        "Every organization to share it with, replacing the current ones; empty makes it private"
      ),
  }),
  restart: z.object({ id }),
  tools: z.object({ id }),
}
