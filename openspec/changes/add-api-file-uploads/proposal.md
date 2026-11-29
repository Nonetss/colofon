## Why

`api_call` sends its body as text, so an agent can't send a file from its disk to a registered API: a multipart upload or a raw binary body has to be done with `curl` and the key outside Colofón.

## What Changes

- A new MCP tool, `api_upload`, checks a call like `api_call` does and returns a single-use ticket with a `curl` command.
- A new backend route, `/mcp/upload`, takes that ticket and the body, adds the API's credential, forwards the bytes unchanged and answers with the masked response.
- The gateway routes `/mcp/upload` to the backend.
- The `colofon` skill and the MCP instructions tell agents when to use it.

Not included: downloading files (binary responses are still only described) and file bodies in the `request` tool.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `openapi-calls`: an agent can send a file or any raw body to an operation of a registered API.
- `http-gateway`: `/mcp/upload` goes to the backend.

## Impact

- `packages/api`: `src/v1/openapi/`, `src/v1/mcp/`, `src/v1/secret/request/send.ts`, `src/server.ts`.
- `apps/backend`: a new route. `apps/gateway`: `routes.caddy`.
- No schema change, no migration, no new env var.
