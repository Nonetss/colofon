## Context

Claude Code's MCP entries accept `headersHelper`, a shell command whose stdout, a JSON object, gives the request headers. Claude Code runs it on every connection and reconnection, at any scope (Claude Code docs, "Use dynamic headers for custom authentication"). `claude mcp add` has no flag for it, but `claude mcp add-json <name> '<json>' --scope user` takes the full entry. Hook commands run through a shell (`sh -c`, or Git Bash on Windows), so `$(cat …)` works in them.

## Goals / Non-Goals

**Goals:**

- One place per site holds the key for Claude Code.
- Rotating the key is a single overwrite.

**Non-Goals:**

- Other clients: Codex, Cursor and the `/me/api-keys` dialog keep their inline headers.
- Encrypting the file: it is protected like the configuration files that held the key before, by its owner-only mode.

## Decisions

- **File:** `~/.config/colofon/<host>.key`, where `<host>` is the origin's host with `:` turned into `_`. One file per site, since a user may use several Colofón sites (`keyFilePath`).
- **Saving it:** `(umask 077 && mkdir -p ~/.config/colofon && printf '%s' '<key>' > <file>)`. The subshell keeps the umask from leaking (`saveKeyCommand`).
- **The MCP's helper:** `echo "{\"x-api-key\":\"$(cat <file>)\"}"`, with no single quotes, so the whole entry fits inside the single-quoted argument of `claude mcp add-json`. The entry is built with `JSON.stringify`, never by hand (`mcpHeadersHelper`, `claudeCodeKeyFileCommand`).
- **The hook:** `curl -fsS --max-time 3 -X POST -H "x-api-key: $(cat <file>)" <origin>/mcp/notices || true`. With the file missing, the request gets a 401, `-f` keeps the error out of the context, and `|| true` keeps the message going.
- **Server name:** the MCP keeps the name `colofon`, as `claude mcp add` uses it. The `ask` rules of the hook entry name the server as before.

## Risks / Trade-offs

- [Installs made before this change keep their inline keys] → Re-running steps 4 and 5 replaces them. The guide says to replace the earlier entries of the same site.
- [`headersHelper` has a 10-second timeout, and `cat` of a local file is instant] → No risk in practice.

## Migration Plan

None on the server. Users re-run the setup procedure.

## Open Questions

None.
