import type { McpServerTool } from "@/features/profile/mcp-servers/model/types"

/** One argument of a tool, read from its input schema. */
export interface McpToolParam {
  name: string
  /** A short type: `string`, `number[]`, `"a" | "b"`, `string | string[]`. */
  type: string
  required: boolean
  description: string | null
}

export interface McpToolHint {
  label: string
  variant: "secondary" | "destructive" | "outline"
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function unionOf(schema: Record<string, unknown>): unknown[] | null {
  if (Array.isArray(schema.anyOf)) return schema.anyOf
  if (Array.isArray(schema.oneOf)) return schema.oneOf
  return null
}

/** A JSON Schema's type as a short label; `any` when it doesn't say. */
export function schemaTypeLabel(schema: unknown): string {
  if (!isRecord(schema)) return "any"
  if (Array.isArray(schema.enum)) {
    return schema.enum.map((value) => JSON.stringify(value)).join(" | ")
  }
  const { type } = schema
  if (type === "array") return `${schemaTypeLabel(schema.items)}[]`
  if (typeof type === "string") return type
  if (Array.isArray(type)) {
    return type.filter((each) => typeof each === "string").join(" | ")
  }
  const union = unionOf(schema)
  if (union !== null) return union.map(schemaTypeLabel).join(" | ")
  return "any"
}

function requiredNames(value: unknown): Set<string> {
  if (!Array.isArray(value)) return new Set()
  return new Set(value.filter((name) => typeof name === "string"))
}

function descriptionOf(property: unknown): string | null {
  if (!isRecord(property)) return null
  const { description } = property
  if (typeof description !== "string" || description.trim() === "") return null
  return description
}

/** The tool's arguments in the order its schema lists them. */
export function toolParams(tool: McpServerTool): McpToolParam[] {
  const { properties, required } = tool.inputSchema
  if (!isRecord(properties)) return []
  const names = requiredNames(required)
  return Object.entries(properties).map(([name, property]) => ({
    name,
    type: schemaTypeLabel(property),
    required: names.has(name),
    description: descriptionOf(property),
  }))
}

/** What the tool says about itself, as badges; only what it declares true. */
export function toolHints(tool: McpServerTool): McpToolHint[] {
  const hints: McpToolHint[] = []
  if (tool.hints.readOnly === true) {
    hints.push({ label: "Solo lectura", variant: "secondary" })
  }
  if (tool.hints.destructive === true && tool.hints.readOnly !== true) {
    hints.push({ label: "Destructiva", variant: "destructive" })
  }
  if (tool.hints.idempotent === true) {
    hints.push({ label: "Idempotente", variant: "outline" })
  }
  if (tool.hints.openWorld === true) {
    hints.push({ label: "Servicios externos", variant: "outline" })
  }
  return hints
}

/** The line under the tool's name: its title, else its description's first line. */
export function toolSummary(tool: McpServerTool): string | null {
  if (tool.title !== null && tool.title !== tool.name) return tool.title
  if (tool.description === null) return null
  const [first] = tool.description.trim().split("\n")
  if (first === undefined) return null
  return first
}
