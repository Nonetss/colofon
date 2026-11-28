## 1. API

- [x] 1.1 Add `v1.mcpServer.tools` (`adminSessionProcedure`, `GET`, input `{ id }`) to `input.ts`, `output.ts`, `handler.ts` and `router.ts`, mapping the runner's tools and failures as design.md describes, and verify with tests in `packages/api/tests/v1/mcp-server/handler.test.ts`: the tools with their hints, the owner's configuration sent, another admin's server `NOT_FOUND`, an API key `FORBIDDEN`, and `BAD_GATEWAY`, `GATEWAY_TIMEOUT` and `SERVICE_UNAVAILABLE`.

## 2. Frontend

- [x] 2.1 Replace `McpServerCard` with `definitions/mcp-server-columns.definition.tsx` and render the servers with `ResourceOverview` and `DataTableView`, the configuration in `McpConfigSheet` opened from the header and the empty state, and verify `check-types`, Biome and `tailwind:check` pass.
- [x] 2.2 Add `McpServerDetailSheet` with `McpToolList` (arguments read from the input schema in `model/mcp-tool-params.ts`, hints as badges, the schema on demand) and `useMcpServerTools`, and verify `check-types` passes.

## 3. Conventions

- [x] 3.1 Update `.agents/skills/stack/references/api/mcp.md` so it states that the owner's `/me/mcp` reads its servers' tools through `v1.mcpServer.tools`, session only.
