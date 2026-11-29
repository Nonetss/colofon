import { describe, expect, test } from "bun:test"
import { readConfig, writeConfig } from "#v1/mcp-server/runner/config"

function problemOf(text: string): string {
  const reading = readConfig(text)
  if (reading.ok) throw new Error("Expected a problem")
  return reading.problem
}

const tickets = {
  command: "uvx",
  args: ["--from", "tickets-mcp==1.0.0", "tickets-mcp"],
  env: { TICKETS_URL: "https://tickets.example", TICKETS_TOKEN: "abc" },
}

describe("readConfig", () => {
  test("reads Cursor's mcpServers", () => {
    expect(readConfig(JSON.stringify({ mcpServers: { tickets } }))).toEqual({
      ok: true,
      servers: [{ name: "tickets", ...tickets }],
    })
  })

  test("reads VS Code's servers, with type stdio and defaults", () => {
    const text = JSON.stringify({
      servers: { git: { type: "stdio", command: "npx" } },
    })
    expect(readConfig(text)).toEqual({
      ok: true,
      servers: [{ name: "git", command: "npx", args: [], env: {} }],
    })
  })

  test.each([
    ["{ nope", "El JSON no es válido"],
    ["[]", "debe ser un objeto JSON"],
    ["{}", "Falta «mcpServers»"],
    ['{"mcpServers": {}, "servers": {}}', "no en los dos"],
    ['{"mcpServers": {}, "inputs": []}', "«inputs» no se admite"],
    ['{"mcpServers": []}', "«mcpServers» debe ser un objeto"],
    [
      '{"mcpServers": {"Tickets": {"command": "uvx"}}}',
      "El nombre «Tickets» no es válido",
    ],
    ['{"mcpServers": {"tickets": "uvx"}}', "«tickets» debe ser un objeto"],
    [
      '{"mcpServers": {"remote": {"type": "http", "url": "https://x"}}}',
      "«remote» es un servidor remoto",
    ],
    [
      '{"mcpServers": {"remote": {"url": "https://x"}}}',
      "«remote» es un servidor remoto",
    ],
    [
      '{"mcpServers": {"tickets": {"command": "uvx", "cwd": "/tmp"}}}',
      "«tickets»: la clave «cwd» no se admite",
    ],
    ['{"mcpServers": {"tickets": {"args": []}}}', "«tickets»: falta «command»"],
    [
      '{"mcpServers": {"tickets": {"command": "uvx", "args": [1]}}}',
      "«tickets»: «args» debe ser una lista",
    ],
    [
      '{"mcpServers": {"tickets": {"command": "uvx", "env": []}}}',
      "«tickets»: «env» debe ser un objeto",
    ],
    [
      '{"mcpServers": {"tickets": {"command": "uvx", "env": {"PORT": 1}}}}',
      "«tickets»: el valor de «env.PORT» debe ser un texto",
    ],
  ])("refuses %s", (text, problem) => {
    expect(problemOf(text)).toContain(problem)
  })

  test("refuses more than 50 servers", () => {
    const servers: Record<string, { command: string }> = {}
    for (let index = 0; index < 51; index += 1) {
      servers[`s${index}`] = { command: "npx" }
    }
    expect(problemOf(JSON.stringify({ mcpServers: servers }))).toContain("50")
  })
})

describe("writeConfig", () => {
  test("writes the servers by name under mcpServers, leaving out empty keys", () => {
    const text = writeConfig([
      { name: "git", command: "npx", args: [], env: {} },
      { name: "tickets", ...tickets },
    ])
    expect(JSON.parse(text)).toEqual({
      mcpServers: { tickets, git: { command: "npx" } },
    })
    expect(Object.keys(JSON.parse(text).mcpServers)).toEqual(["git", "tickets"])
  })

  test("writes an empty configuration", () => {
    expect(JSON.parse(writeConfig([]))).toEqual({ mcpServers: {} })
  })

  test("what it writes reads back the same", () => {
    const servers = [{ name: "tickets", ...tickets }]
    expect(readConfig(writeConfig(servers))).toEqual({ ok: true, servers })
  })
})
