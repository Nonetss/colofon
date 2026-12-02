import { describe, expect, test } from "bun:test"
import {
  MCP_HOSTED_ADMIN_TOOL_NAMES,
  MCP_HOSTED_TOOL_NAMES,
  MCP_OPENAPI_TOOL_NAMES,
  MCP_SECRET_TOOL_NAMES,
  MCP_SSH_TOOL_NAMES,
  MCP_TOOL_NAMES,
} from "#v1/mcp/clients/setup"
import {
  DOCUMENTATION_TOOLS,
  TOOL_PERMISSIONS,
  toolAllowed,
} from "#v1/mcp/server/permissions"

const everyTool: string[] = [
  ...MCP_TOOL_NAMES,
  ...MCP_SECRET_TOOL_NAMES,
  ...MCP_SSH_TOOL_NAMES,
  ...MCP_OPENAPI_TOOL_NAMES,
  ...MCP_HOSTED_TOOL_NAMES,
  ...MCP_HOSTED_ADMIN_TOOL_NAMES,
]

describe("tool permissions", () => {
  test("every served tool reads the documentation or needs one permission", () => {
    for (const name of everyTool) {
      const known =
        DOCUMENTATION_TOOLS.includes(name) ||
        TOOL_PERMISSIONS[name] !== undefined
      expect(known).toBe(true)
    }
  })

  test("a key with no permission keeps only the documentation tools", () => {
    const kept = everyTool.filter((name) => toolAllowed(name, () => false))
    expect(kept.sort()).toEqual([...DOCUMENTATION_TOOLS].sort())
  })

  test("a tool nobody declared is never served to a limited key", () => {
    expect(toolAllowed("new_tool", () => true)).toBe(false)
  })
})
