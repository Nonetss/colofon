import type { AppRouterClient } from "@nonete/api/router"

type McpServerClient = AppRouterClient["v1"]["mcpServer"]

type McpServerList = Awaited<ReturnType<McpServerClient["list"]>>

type McpServerTools = Awaited<ReturnType<McpServerClient["tools"]>>

/** One of the admin's hosted MCP servers, with its state. */
export type McpServerItem = McpServerList["servers"][number]

export type McpServerStatus = McpServerItem["state"]["status"]

/** A tool one of the admin's servers declares. */
export type McpServerTool = McpServerTools["tools"][number]
