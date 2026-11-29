import { z } from "zod"
import { SERVER_STATUSES } from "#v1/mcp-server/runner/client"

const organization = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
})

const status = z
  .enum([...SERVER_STATUSES, "unknown"])
  .describe("The process's state in the runner; unknown when it doesn't answer")

const state = z.object({
  status,
  startedAt: z.string().nullable(),
  toolCount: z
    .number()
    .nullable()
    .describe("Once started, how many tools it lists"),
  failure: z.string().nullable().describe("Why it failed, when it did"),
  stderr: z.array(z.string()).describe("The last lines it wrote to stderr"),
})

const config = z.object({
  config: z
    .string()
    .describe("The configuration as JSON text, under mcpServers"),
})

const hint = z
  .boolean()
  .nullable()
  .describe("What the server declares; null when it says nothing")

const tool = z.object({
  name: z.string(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  inputSchema: z
    .record(z.string(), z.unknown())
    .describe("The JSON Schema of its arguments, as the server declares it"),
  hints: z
    .object({
      readOnly: hint,
      destructive: hint,
      idempotent: hint,
      openWorld: hint,
    })
    .describe("The behaviour hints of its annotations"),
})

export const mcpServerOutput = {
  status: z.object({
    enabled: z.boolean().describe("Whether the MCP runner is configured"),
  }),
  config,
  saveConfig: config,
  list: z.object({
    runnerReachable: z.boolean(),
    servers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        command: z.string(),
        organizations: z
          .array(organization)
          .describe("The organizations it is shared with, by name"),
        state,
        updatedAt: z.string(),
      })
    ),
  }),
  share: z.object({
    id: z.string(),
    organizations: z.array(organization),
  }),
  restart: z.object({ id: z.string(), success: z.boolean() }),
  tools: z.object({ tools: z.array(tool) }),
  available: z.object({
    servers: z.array(
      z.object({
        id: z.string(),
        address: z
          .string()
          .describe(
            "How an agent names it: <name>, or <organization>/<name> for a shared one"
          ),
        name: z.string(),
        ownerName: z.string(),
        organization: organization
          .nullable()
          .describe(
            "The organization it comes through; null for the caller's own"
          ),
        status,
      })
    ),
  }),
}
