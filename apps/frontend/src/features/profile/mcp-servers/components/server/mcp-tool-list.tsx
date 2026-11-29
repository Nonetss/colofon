import { useState } from "react"
import { Text } from "@/components/shared/brand/typography"
import { JsonView } from "@/components/shared/data-display/code/json-view"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  type McpToolParam,
  toolHints,
  toolParams,
  toolSummary,
} from "@/features/profile/mcp-servers/model/mcp-tool-params"
import type { McpServerTool } from "@/features/profile/mcp-servers/model/types"

function schemaToggleLabel(open: boolean): string {
  if (open) return "Ocultar el esquema JSON"
  return "Ver el esquema JSON"
}

function ToolParams({ params }: { params: McpToolParam[] }) {
  if (params.length === 0) {
    return (
      <Text as="p" variant="compact" tone="muted">
        No recibe argumentos.
      </Text>
    )
  }
  return (
    <ul aria-label="Argumentos" className="divide-y rounded-md border">
      {params.map((param) => (
        <li key={param.name} className="flex flex-col gap-1 px-3 py-2">
          <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <Text variant="data" className="font-medium">
              {param.name}
            </Text>
            <Text variant="data" tone="muted" className="break-all">
              {param.type}
            </Text>
            {param.required && <Badge variant="outline">Obligatorio</Badge>}
          </span>
          {param.description !== null && (
            <Text as="p" variant="compact" tone="muted">
              {param.description}
            </Text>
          )}
        </li>
      ))}
    </ul>
  )
}

function ToolSchema({ tool }: { tool: McpServerTool }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {schemaToggleLabel(open)}
      </Button>
      {open && (
        <JsonView
          value={tool.inputSchema}
          variant="flush"
          className="max-h-80 w-full"
        />
      )}
    </div>
  )
}

/**
 * The tools a hosted server declares, one row each: its name, what it says
 * about itself (read-only, destructive...) and, open, its description and
 * arguments, as an agent sees them through `mcp_tools`.
 */
export function McpToolList({ tools }: { tools: McpServerTool[] }) {
  return (
    <Accordion className="rounded-md border px-3">
      {tools.map((tool) => {
        const summary = toolSummary(tool)
        return (
          <AccordionItem key={tool.name} value={tool.name}>
            <AccordionTrigger className="py-3 hover:no-underline">
              <span className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <Text variant="data" className="font-medium break-all">
                    {tool.name}
                  </Text>
                  {toolHints(tool).map((hint) => (
                    <Badge key={hint.label} variant={hint.variant}>
                      {hint.label}
                    </Badge>
                  ))}
                </span>
                {summary !== null && (
                  <Text variant="compact" tone="muted" className="line-clamp-2">
                    {summary}
                  </Text>
                )}
              </span>
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-4">
              {tool.description !== null && (
                <Text as="p" variant="compact" className="whitespace-pre-line">
                  {tool.description}
                </Text>
              )}
              <div className="flex flex-col gap-2">
                <Text variant="label" tone="muted">
                  Argumentos
                </Text>
                <ToolParams params={toolParams(tool)} />
              </div>
              <ToolSchema tool={tool} />
            </AccordionContent>
          </AccordionItem>
        )
      })}
    </Accordion>
  )
}
