import { openapi } from "@orpc/openapi"
import { adminSessionProcedure, keyAccess, protectedProcedure } from "#index"
import { mcpServerHandler } from "#v1/mcp-server/handler"
import { mcpServerInput } from "#v1/mcp-server/input"
import { mcpServerOutput } from "#v1/mcp-server/output"

const tags = ["Hosted MCP servers"]

export const mcpServerRouter = {
  status: protectedProcedure
    .meta(
      keyAccess("mcp:call"),
      openapi({
        summary: "Whether hosted MCP servers are on",
        description:
          "Answers enabled: true when the backend is configured with the MCP runner's address and token. Every other hosted MCP procedure is SERVICE_UNAVAILABLE otherwise.",
        tags,
        method: "GET",
      })
    )
    .output(mcpServerOutput.status)
    .handler(() => mcpServerHandler.status()),

  config: adminSessionProcedure
    .meta(
      openapi({
        summary: "Read the caller's hosted MCP configuration",
        description:
          "Returns the admin's hosted MCP servers as JSON text under mcpServers, by name, with their environment as written (tokens included). Only for admins, from a browser session.",
        tags,
        method: "GET",
      })
    )
    .output(mcpServerOutput.config)
    .handler(({ context }) => mcpServerHandler.config({ context })),

  saveConfig: adminSessionProcedure
    .meta(
      openapi({
        summary: "Replace the caller's hosted MCP configuration",
        description:
          "Replaces every hosted MCP server of the admin's with those of a VS Code- or Cursor-style JSON (mcpServers or servers; command, args, env): a new name creates a server, a missing one deletes it with its shares, a changed one restarts on its next use. BAD_REQUEST, with a message naming the server and the key, when the JSON is invalid. Only for admins, from a browser session.",
        tags,
        method: "PUT",
      })
    )
    .input(mcpServerInput.saveConfig)
    .output(mcpServerOutput.saveConfig)
    .handler(({ context, input }) =>
      mcpServerHandler.saveConfig({ context, input })
    ),

  list: adminSessionProcedure
    .meta(
      openapi({
        summary: "List the caller's hosted MCP servers",
        description:
          "Returns the admin's hosted MCP servers in name order, each with the organizations it is shared with and its state in the runner (status, start, tool count, failure and last stderr lines); unknown when the runner doesn't answer. Never their arguments or environment. Only for admins, from a browser session.",
        tags,
        method: "GET",
      })
    )
    .output(mcpServerOutput.list)
    .handler(({ context }) => mcpServerHandler.list({ context })),

  share: adminSessionProcedure
    .meta(
      openapi({
        summary: "Share a hosted MCP server with organizations",
        description:
          "Replaces the organizations one of the admin's hosted MCP servers is shared with; their members' agents can then use it through the MCP, with the admin's configuration. Every organization must be one the caller belongs to (NOT_FOUND otherwise). CONFLICT when another server with that name is already shared with one of them. Only for admins, from a browser session.",
        tags,
        method: "PUT",
      })
    )
    .input(mcpServerInput.share)
    .output(mcpServerOutput.share)
    .handler(({ context, input }) =>
      mcpServerHandler.share({ context, input })
    ),

  restart: adminSessionProcedure
    .meta(
      openapi({
        summary: "Restart a hosted MCP server",
        description:
          "Stops the process of one of the admin's hosted MCP servers; its next use starts it again. SERVICE_UNAVAILABLE when the runner doesn't answer. Only for admins, from a browser session.",
        tags,
        method: "POST",
      })
    )
    .input(mcpServerInput.restart)
    .output(mcpServerOutput.restart)
    .handler(({ context, input }) =>
      mcpServerHandler.restart({ context, input })
    ),

  tools: adminSessionProcedure
    .meta(
      openapi({
        summary: "List the tools of a hosted MCP server",
        description:
          "Returns the tools one of the admin's hosted MCP servers declares, each with its title, description, input schema and behaviour hints, starting its process when it isn't running. SERVICE_UNAVAILABLE when the runner doesn't answer, BAD_GATEWAY when the server fails to start or answers wrongly, GATEWAY_TIMEOUT when it doesn't answer in time. Only for admins, from a browser session: an API key can't list them.",
        tags,
        method: "GET",
      })
    )
    .input(mcpServerInput.tools)
    .output(mcpServerOutput.tools)
    .handler(({ context, input }) =>
      mcpServerHandler.tools({ context, input })
    ),

  available: protectedProcedure
    .meta(
      keyAccess("mcp:call"),
      openapi({
        summary: "List the hosted MCP servers the caller can use",
        description:
          "Returns the caller's own hosted MCP servers (while they are an admin) and those shared with them through an organization (while they and the owner are members and the owner is an admin), each with the address an agent names it by and its status. Accepts an API key, so the MCP can list them for an agent.",
        tags,
        method: "GET",
      })
    )
    .output(mcpServerOutput.available)
    .handler(({ context }) => mcpServerHandler.available({ context })),
}
