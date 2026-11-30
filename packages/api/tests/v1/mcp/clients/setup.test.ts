import { describe, expect, test } from "bun:test"
import {
  claudeCodeCommand,
  claudeCodeKeyFileCommand,
  claudeCodeNoticesHook,
  codexConfig,
  keyFilePath,
  mcpServersJson,
  mcpUrl,
  noticesHookCommand,
  noticesUrl,
  saveKeyCommand,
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

describe("keyFilePath", () => {
  test("is one file per site, named by its host", () => {
    expect(keyFilePath(origin)).toBe("~/.config/colofon/doc.example.com.key")
    expect(keyFilePath("https://localhost:4321")).toBe(
      "~/.config/colofon/localhost_4321.key"
    )
  })
})

describe("saveKeyCommand", () => {
  test("writes the key to the site's file, readable only by the user", () => {
    expect(saveKeyCommand(origin, key)).toBe(
      "(umask 077 && mkdir -p ~/.config/colofon && printf '%s' 'sk_secret' > ~/.config/colofon/doc.example.com.key)"
    )
  })
})

describe("claudeCodeKeyFileCommand", () => {
  test("adds the MCP at user scope with a helper reading the key file", () => {
    const command = claudeCodeKeyFileCommand(origin)
    const prefix = "claude mcp add-json colofon --scope user '"
    expect(command.startsWith(prefix)).toBe(true)
    expect(command.endsWith("'")).toBe(true)
    const json = command.slice(prefix.length, -1)
    expect(json).not.toContain("'")
    expect(JSON.parse(json)).toEqual({
      type: "http",
      url: "https://doc.example.com/mcp",
      headersHelper:
        'echo "{\\"x-api-key\\":\\"$(cat ~/.config/colofon/doc.example.com.key)\\"}"',
    })
    expect(command).not.toContain("sk_")
  })
})

describe("noticesHookCommand", () => {
  test("posts with the key from the key file, gives up after 3 seconds and never fails", () => {
    expect(noticesHookCommand(origin)).toBe(
      'curl -fsS --max-time 3 -X POST -H "x-api-key: $(cat ~/.config/colofon/doc.example.com.key)" https://doc.example.com/mcp/notices || true'
    )
  })
})

describe("claudeCodeNoticesHook", () => {
  test("runs the command when a session opens and with every message, and asks before sending", () => {
    const hook = {
      hooks: [
        {
          type: "command",
          command: noticesHookCommand(origin),
          timeout: 5,
        },
      ],
    }

    expect(JSON.parse(claudeCodeNoticesHook(origin, "colofon-acme"))).toEqual({
      permissions: {
        ask: ["mcp__colofon-acme__notify", "mcp__colofon-acme__notice_reply"],
      },
      hooks: { SessionStart: [hook], UserPromptSubmit: [hook] },
    })
  })
})
