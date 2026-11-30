## Why

Claude Code's setup leaves the user's API key written in two places per site: the MCP's configuration (`claude mcp add --header "x-api-key: …"`) and the notices hook in `~/.claude/settings.json`. Rotating the key means finding and editing both, and every new place that needs it (another hook) adds a copy.

## What Changes

- The `/llms.txt` setup procedure keeps the key in one file per site, `~/.config/colofon/<host>.key`, readable only by the user, and has every Claude Code piece read it from there:
  - **The MCP** is added with `claude mcp add-json` and a `headersHelper` that prints the `x-api-key` header from the file. Claude Code runs it on every connection.
  - **The notices hook** sends the key with `$(cat …)` from the same file, instead of carrying it.
- Rotating the key is overwriting that file and reconnecting the MCP (`/mcp`). The guide says so.
- The `/me/api-keys` dialog keeps its one-line `claude mcp add` command for a quick manual setup.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `documentation-llm-text`:
  - the guide's MCP connection for Claude Code saves the key file and uses `headersHelper`;
  - step 5's hook reads the key from the file;
  - the guide explains rotating the key.

## Impact

- `packages/api/src/v1/mcp/clients/setup.ts`:
  - new `keyFilePath`, `saveKeyCommand`, `mcpHeadersHelper` and `claudeCodeKeyFileCommand`;
  - `noticesHookCommand` and `claudeCodeNoticesHook` lose the key parameter.
- `packages/api/src/v1/docs/text/llm-text.ts` and its tests, `packages/api/skills/colofon/SKILL.md`, `.agents/skills/stack/references/api/mcp.md`.
