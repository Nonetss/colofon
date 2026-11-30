import { describe, expect, test } from "bun:test"
import {
  claudeCodeCommand,
  claudeCodeNoticesHook,
  codexConfig,
  mcpServersJson,
  mcpUrl,
  noticesHookCommand,
  noticesUrl,
} from "#v1/mcp/clients/setup"

const origin = "https://doc.example.com"
const key = "sk_secret"

describe("mcpUrl", () => {
  test("is /mcp on the site", () => {
    expect(mcpUrl(origin)).toBe("https://doc.example.com/mcp")
  })
})

describe("claudeCodeCommand", () => {
  test("adds the HTTP server with the key as its header", () => {
    expect(claudeCodeCommand(origin, key)).toBe(
      'claude mcp add --transport http colofon https://doc.example.com/mcp --header "x-api-key: sk_secret"'
    )
  })
})

describe("codexConfig", () => {
  test("is a config.toml table with the URL and the header", () => {
    expect(codexConfig(origin, key)).toBe(
      [
        "[mcp_servers.colofon]",
        'url = "https://doc.example.com/mcp"',
        'http_headers = { "x-api-key" = "sk_secret" }',
      ].join("\n")
    )
  })
})

describe("mcpServersJson", () => {
  test("is valid JSON with the server under mcpServers", () => {
    expect(JSON.parse(mcpServersJson(origin, key))).toEqual({
      mcpServers: {
        colofon: {
          url: "https://doc.example.com/mcp",
          headers: { "x-api-key": "sk_secret" },
        },
      },
    })
  })
})

describe("noticesUrl", () => {
  test("is /mcp/notices on the site", () => {
    expect(noticesUrl(origin)).toBe("https://doc.example.com/mcp/notices")
  })
})

describe("noticesHookCommand", () => {
  test("posts with the key, gives up after 3 seconds and never fails", () => {
    expect(noticesHookCommand(origin, key)).toBe(
      "curl -fsS --max-time 3 -X POST -H 'x-api-key: sk_secret' https://doc.example.com/mcp/notices || true"
    )
  })
})

describe("claudeCodeNoticesHook", () => {
  test("runs the command when a session opens and with every message, and asks before sending", () => {
    const hook = {
      hooks: [
        {
          type: "command",
          command: noticesHookCommand(origin, key),
          timeout: 5,
        },
      ],
    }

    expect(
      JSON.parse(claudeCodeNoticesHook(origin, key, "colofon-acme"))
    ).toEqual({
      permissions: {
        ask: ["mcp__colofon-acme__notify", "mcp__colofon-acme__notice_reply"],
      },
      hooks: { SessionStart: [hook], UserPromptSubmit: [hook] },
    })
  })
})
