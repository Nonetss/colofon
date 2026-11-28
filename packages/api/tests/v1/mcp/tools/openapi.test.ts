import { describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import {
  apiDeleteTool,
  apiOperationsTool,
  apiOperationTool,
  apiSaveTool,
  apisTool,
  MAX_OPERATION_TEXT,
  type OpenApiAccess,
} from "#v1/mcp/tools/openapi"
import type { Operation } from "#v1/openapi/operations"

const origin = "https://docs.example.org"

function text(result: CallToolResult): string {
  const [first] = result.content
  if (first?.type !== "text") throw new Error("no text content")
  return first.text
}

function operation(index: number): Operation {
  return {
    id: `op${index}`,
    method: "GET",
    path: `/items/${index}`,
    summary: null,
    description: null,
    tags: [],
    deprecated: false,
    parameters: [],
    requestBody: null,
    responses: {},
  }
}

const unused = async () => ({ ok: false as const, message: "not used" })

function access(overrides: Partial<OpenApiAccess["executor"]> = {}) {
  const executor: OpenApiAccess["executor"] = {
    operations: unused,
    operation: unused,
    call: unused,
    save: unused,
    remove: unused,
  }
  Object.assign(executor, overrides)
  const value: OpenApiAccess = {
    list: async () => ({
      enabled: true,
      apis: [],
      shared: [
        {
          id: "api-1",
          name: "metricas",
          description: "Paneles de producción",
          effectiveBaseUrl: "https://grafana.acme.lan/api",
          title: "Grafana",
          version: "11",
          operationCount: 2,
          fetchedAt: "2026-01-01T00:00:00.000Z",
          hasCredential: true,
          allowWrite: false,
          status: "credential-unreadable",
          lastUsedAt: null,
          organization: { id: "org-1", name: "Infra", slug: "infra" },
          ownerName: "Ana",
          address: "infra/metricas",
        },
      ],
    }),
    executor,
  }
  return value
}

describe("apis", () => {
  test("shows a shared API with its address, owner, reading-only methods and why it can't be used", async () => {
    const result = await apisTool({ openapi: access(), origin })

    const shown = text(result)
    expect(shown).toContain("## infra/metricas")
    expect(shown).toContain("Shared with you by Ana")
    expect(shown).toContain("reading methods only")
    expect(shown).toContain("Unusable:")
    expect(result.structuredContent).toMatchObject({
      apis: [{ address: "infra/metricas", ownerName: "Ana" }],
    })
  })
})

describe("api_operations", () => {
  test("shows at most 100 and says how many matched", async () => {
    const operations = Array.from({ length: 150 }, (_, index) =>
      operation(index)
    )
    const result = await apiOperationsTool({
      openapi: access({
        operations: async () => ({
          ok: true,
          value: { operations, total: 150 },
        }),
      }),
      origin,
      input: { address: "grafana" },
    })

    const shown = text(result)
    expect(shown).toContain("150 operations match; showing the first 100")
    expect(shown).toContain("`op99`")
    expect(shown).not.toContain("`op100`")
    expect(shown).toContain("third party")
  })

  test("an unknown API is a tool error", async () => {
    const result = await apiOperationsTool({
      openapi: access(),
      origin,
      input: { address: "nada" },
    })

    expect(result.isError).toBe(true)
  })
})

describe("api_operation", () => {
  test("cuts a description longer than 100 KB with a notice", async () => {
    const result = await apiOperationTool({
      openapi: access({
        operation: async () => ({
          ok: true,
          value: {
            id: "big",
            method: "GET",
            path: "/big",
            summary: null,
            description: "x".repeat(200 * 1024),
            deprecated: false,
            tags: [],
            parameters: [],
            requestBody: null,
            responses: {},
          },
        }),
      }),
      origin,
      input: { address: "grafana", operation: "big" },
    })

    const shown = text(result)
    expect(Buffer.byteLength(shown)).toBeLessThan(MAX_OPERATION_TEXT + 1024)
    expect(shown).toContain("[Cut at 100 KB")
  })
})

describe("api_save and api_delete", () => {
  test("a saved API shows where its key goes, never the key", async () => {
    const result = await apiSaveTool({
      openapi: access({
        save: async () => ({
          ok: true,
          value: {
            created: true,
            api: {
              id: "api-1",
              name: "playbook",
              description: null,
              effectiveBaseUrl: "https://playbook.example/api",
              title: "Playbook Runner API",
              version: "v1",
              operationCount: 81,
              fetchedAt: "2026-01-01T00:00:00.000Z",
              hasCredential: true,
              allowWrite: false,
              status: "usable",
              lastUsedAt: null,
              specUrl: "https://playbook.example/api/openapi.json",
              baseUrl: null,
              fetchError: null,
              fetchErrorAt: null,
              credential: {
                kind: "header",
                headerName: "X-Api-Key",
                paramName: null,
                username: null,
              },
              organizations: [],
              createdAt: "2026-01-01T00:00:00.000Z",
              updatedAt: "2026-01-01T00:00:00.000Z",
            },
          },
        }),
      }),
      origin,
      input: {
        name: "playbook",
        specUrl: "https://playbook.example/api/openapi.json",
        credential: { kind: "header", headerName: "X-Api-Key", value: "k" },
      },
    })

    const shown = text(result)
    expect(shown).toContain("Created the API playbook.")
    expect(shown).toContain("- Key: header X-Api-Key")
    expect(shown).toContain("- Operations: 81")
    expect(shown).toContain("reading methods only")
  })

  test("a refusal is a tool error with its reason", async () => {
    const result = await apiDeleteTool({
      openapi: access({
        remove: async () => ({
          ok: false,
          message: "No tienes ninguna API llamada nada",
        }),
      }),
      origin,
      input: { name: "nada" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe("No tienes ninguna API llamada nada")
  })
})
