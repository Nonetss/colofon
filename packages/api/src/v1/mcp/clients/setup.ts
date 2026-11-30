// How a client connects to the documentation MCP with an API key: its
// address and the config each client reads. The created-key dialog on
// `/me/api-keys` shows them with the new key, and `/llms.txt` shows the Claude
// Code one with a placeholder, so both stay the same. No imports: the dialog's
// browser bundle loads this file on its own.

/**
 * The documentation tools the server always registers
 * (`v1/mcp/server/register/docs.ts`), as `/llms.txt` names them;
 * `tests/v1/mcp/endpoints/http.test.ts` checks they are the ones it lists.
 */
export const MCP_TOOL_NAMES = [
  "repositories",
  "search",
  "index",
  "read",
  "entity",
  "skills",
  "skill",
  "my_repositories",
  "add_repository",
  "sync",
  "list_files",
  "read_files",
  "commit_files",
  "notify",
  "notices",
  "notices_sent",
  "notice_reply",
  "notice_withdraw",
] as const

/**
 * The tools the server adds when the secrets feature is on
 * (`SECRETS_ENCRYPTION_KEY` set), which the frontend can't tell.
 */
export const MCP_SECRET_TOOL_NAMES = ["secrets", "request"] as const

/**
 * The SSH tools, also added when the secrets feature is on: the SSH
 * credentials are encrypted with the same key.
 */
export const MCP_SSH_TOOL_NAMES = [
  "ssh_servers",
  "ssh_credentials",
  "ssh_save_server",
  "ssh_delete_server",
  "ssh_save_group",
  "ssh_delete_group",
  "ssh",
] as const

/**
 * The API tools, also added when the secrets feature is on: the API
 * credentials are encrypted with the same key.
 */
export const MCP_OPENAPI_TOOL_NAMES = [
  "apis",
  "api_operations",
  "api_operation",
  "api_call",
  "api_upload",
  "api_save",
  "api_delete",
  "api_document",
] as const

/**
 * The tools the server adds when the MCP runner is configured
 * (`MCP_RUNNER_URL` and `MCP_RUNNER_TOKEN` set), which the frontend can't
 * tell either.
 */
export const MCP_HOSTED_TOOL_NAMES = [
  "mcp_servers",
  "mcp_tools",
  "mcp_call",
] as const

/** The tools it adds on top of those for an admin. */
export const MCP_HOSTED_ADMIN_TOOL_NAMES = [
  "mcp_config",
  "mcp_save_config",
] as const

/** The name every client lists the server under. */
export const SERVER_NAME = "colofon"

/** The documentation MCP's address on `origin`. */
export function mcpUrl(origin: string): string {
  return `${origin}/mcp`
}

/** Claude Code's command, which stores the server in the project's config. */
export function claudeCodeCommand(origin: string, key: string): string {
  return `claude mcp add --transport http ${SERVER_NAME} ${mcpUrl(origin)} --header "x-api-key: ${key}"`
}

/** Codex's `config.toml` entry: `codex mcp add` can't set a header. */
export function codexConfig(origin: string, key: string): string {
  return [
    `[mcp_servers.${SERVER_NAME}]`,
    `url = "${mcpUrl(origin)}"`,
    `http_headers = { "x-api-key" = "${key}" }`,
  ].join("\n")
}

/** The `mcpServers` JSON that Cursor and most other clients read. */
export function mcpServersJson(origin: string, key: string): string {
  const config = {
    mcpServers: {
      [SERVER_NAME]: { url: mcpUrl(origin), headers: { "x-api-key": key } },
    },
  }
  return JSON.stringify(config, null, 2)
}

/** The notices endpoint the Claude Code hook calls, on `origin`. */
export function noticesUrl(origin: string): string {
  return `${origin}/mcp/notices`
}

/**
 * Where Claude Code keeps the user's key for the site at `origin`, one file
 * per site, read by the MCP's `headersHelper` and the notices hook, so the
 * key lives in one place and rotating it is overwriting this file.
 */
export function keyFilePath(origin: string): string {
  const host = new URL(origin).host.replaceAll(":", "_")
  return `~/.config/colofon/${host}.key`
}

/** Saves `key` in the site's key file, readable only by the user. */
export function saveKeyCommand(origin: string, key: string): string {
  return `(umask 077 && mkdir -p ~/.config/colofon && printf '%s' '${key}' > ${keyFilePath(origin)})`
}

/**
 * The MCP's `headersHelper`: prints the `x-api-key` header from the key
 * file. No single quotes, so the entry fits a single-quoted shell argument.
 */
export function mcpHeadersHelper(origin: string): string {
  return `echo "{\\"x-api-key\\":\\"$(cat ${keyFilePath(origin)})\\"}"`
}

/**
 * Claude Code's command adding the MCP at user scope with the key read from
 * the key file on every connection (`claude mcp add` can't set a helper).
 */
export function claudeCodeKeyFileCommand(origin: string): string {
  const entry = {
    type: "http",
    url: mcpUrl(origin),
    headersHelper: mcpHeadersHelper(origin),
  }
  return `claude mcp add-json ${SERVER_NAME} --scope user '${JSON.stringify(entry)}'`
}

/**
 * The hook's command: takes the user's pending notices and prints them for
 * the agent's context, with the key read from the site's key file. It gives
 * up after a few seconds and never fails, so a slow or unreachable site (or
 * a missing key file) never holds up or breaks a message; `-f` keeps an
 * error page out of the context.
 */
export function noticesHookCommand(origin: string): string {
  return `curl -fsS --max-time 3 -X POST -H "x-api-key: $(cat ${keyFilePath(origin)})" ${noticesUrl(origin)} || true`
}

/**
 * The tools that send something on the user's behalf, which Claude Code must
 * ask the user about before every call.
 */
export const NOTICE_SENDING_TOOL_NAMES = ["notify", "notice_reply"] as const

/** Claude Code's permission rule name for one tool of the MCP `server`. */
export function claudeCodeToolRule(server: string, tool: string): string {
  return `mcp__${server}__${tool}`
}

/**
 * The `~/.claude/settings.json` entries of the notices hook, to merge into
 * the file without dropping the hooks and rules already there: the same
 * command when a session opens and with every message, and `ask` rules so
 * Claude Code asks the user before the agent sends a notice or a reply,
 * whatever permission mode it runs in. `server` is the name the site's MCP
 * was connected under.
 */
export function claudeCodeNoticesHook(origin: string, server: string): string {
  const hook = {
    hooks: [
      {
        type: "command",
        command: noticesHookCommand(origin),
        timeout: 5,
      },
    ],
  }
  const settings = {
    permissions: {
      ask: NOTICE_SENDING_TOOL_NAMES.map((tool) =>
        claudeCodeToolRule(server, tool)
      ),
    },
    hooks: {
      SessionStart: [hook],
      UserPromptSubmit: [hook],
    },
  }
  return JSON.stringify(settings, null, 2)
}
