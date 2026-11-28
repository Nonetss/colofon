## Why

Installing or changing a hosted MCP server means opening `/me/mcp` and editing its JSON by hand. An admin whose agent is connected to Colofón's MCP wants to ask for it there: read the configuration, change it and save it.

## What Changes

- Two new tools in Colofón's MCP, `mcp_config` and `mcp_save_config`, that read and save the same JSON the profile's editor holds, with the same format, validation and effects: saving replaces every one of the caller's servers.
- They are listed only to admins, and only while the hosted servers feature is on. Any API key of an admin gets them.
- `mcp_config` shows every `env` value as `***`; saving `***` keeps the value already stored, so tokens don't travel into the agent's conversation and a change doesn't require retyping them.
- Sharing a server with organizations stays in the web.
- The REST and RPC procedures don't change: reading and saving the configuration there still takes a browser session.
- **Security consequence:** an admin's API key can now run any command on the MCP runner. Until now it could only use the servers already installed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `hosted-mcp-servers`: the configuration can also be read and saved through the MCP, by an admin, with masked `env` values.
- `documentation-mcp`: admins are served the two new tools, which join the tool list, the instructions and the annotations.

## Impact

- `packages/api/src/v1/mcp-server/`: the read and save logic moves where both the procedures and the MCP tools can call it.
- `packages/api/src/v1/mcp/`: `server.ts`, `tools/hosted.ts`, `setup.ts`, and `apps/backend/src/routers/mcp.ts`.
- Texts that list the tools: the `colofon` skill, `llms.txt`'s guide, the `stack` MCP reference and the site's agent docs.
- No frontend, database, environment or runner change.
- Depends on `hosted-mcp-server-tools-view` being committed: both edit `v1/mcp-server`.
