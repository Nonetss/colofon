## 1. Schema

- [x] 1.1 Make `open_api.spec_url` nullable and add the `open_api_document` table in `packages/db/src/schema/openapi/openapi.ts` (no migration; verify `check-types`)

## 2. API: stored documents

- [x] 2.1 `readDocument` without a spec URL (relative servers unresolved, its own refusal text), with tests in `packages/api/tests/v1/openapi/document.test.ts`
- [x] 2.2 `input.ts` / `output.ts`: `document` besides `specUrl` (exactly one on create, not both on update), nullable `specUrl` out, the `document` procedure's schemas; tests in `input.test.ts`
- [x] 2.3 `store.ts`: create, update (switching source), refresh refusal, reading the text, `saveApiByName`; tests in `store.test.ts` and `handler.test.ts` (rejections record no write)
- [x] 2.4 `handler.ts` / `router.ts`: `v1.openApi.document`, owner only, tests in `handler.test.ts`
- [x] 2.5 `apps/backend`: 25 MB for signed-in `openApi.create` and `update` on `/rpc` (verify `check-types`)

## 3. MCP

- [x] 3.1 Tickets with a kind and `/mcp/upload` receiving a document and serving a download; tests in `tickets.test.ts` and `mcp/upload.test.ts`
- [x] 3.2 `api_save` with `document` and `uploadDocument`, and `api_document`; server registration, instructions and `MCP_OPENAPI_TOOL_NAMES`; tests in `mcp/tools`
- [x] 3.3 Update the `colofon` skill and `.agents/skills/stack` (`references/api/mcp.md`, `SKILL.md`) and verify the skill tests pass

## 4. Frontend

- [x] 4.1 Form model: source and document draft, problems, create and update inputs; tests in `openapi-forms.test.ts`
- [x] 4.2 Form dialog: source picker, textarea, file loading, loading the stored text; the table hides "Actualizar documento" for stored documents (verify `check-types`)

## 5. Validation

- [x] 5.1 `bun run check-types`, Biome and `bun run test` from the repo root (`mcp-runner#check-types` fails in `src/transport.ts`, untouched here)
