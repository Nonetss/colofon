## Why

The `/me/mcp` screen shows each hosted server as a card with its command, its shares and a dump of its stderr labelled as errors, and the JSON editor takes most of the page. An admin can't see what a server offers: its tools are only reachable through the MCP's `mcp_tools`, from an agent. The "Reiniciar" action stops the process, and the server then reads as stopped, which looks like a failure.

## What Changes

- `/me/mcp` lists the servers in a table (name and command, state, tool count, shares, row actions) like the other profile sections, with the JSON editor moved to a sheet opened from the page header ("Editar configuración"), or from the empty state.
- Opening a server shows a detail sheet: its state with the reason it failed and when it started, its command and shares, the share and restart actions, the tools it declares (name, title or description, the behaviour hints it declares, its arguments with type and whether they are required, and its JSON Schema on demand) and its last stderr lines, presented as the process's output, not as errors.
- A new procedure, `v1.mcpServer.tools`, lists the tools of one of the admin's own servers, starting it when it isn't running. Like the rest of the section it is only for admins from a browser session, so an API key can't list them over REST; agents keep using `mcp_tools`.
- A stopped server's state explains that it starts on its next use.

## Capabilities

### New Capabilities

### Modified Capabilities
- `hosted-mcp-servers`: the profile section's layout (table, configuration sheet, detail sheet) and a new requirement for reading one's own server's tools from the profile.

## Impact

- `packages/api/src/v1/mcp-server/`: `input.ts`, `output.ts`, `handler.ts` and `router.ts` gain `tools`; tests in `packages/api/tests/v1/mcp-server/handler.test.ts`.
- `apps/frontend/src/features/profile/mcp-servers/`: the card is replaced by a column definition, a detail sheet, a tool list and a configuration sheet.
- No database, environment or runner change.
