## 1. Database schema (the user generates the migration)

- [x] 1.1 Add `packages/db/src/schema/openapi/` with `open_api`, `open_api_credential` (one row per API, `api_id` unique) and `open_api_share` as design.md "Tables" describes, their relations in `packages/db/src/relations.ts` and row factories in `packages/db/testing/rows.ts`, export it from `packages/db/src/schema/index.ts`, and verify `bun run check-types` passes
- [x] 1.2 Stop and ask the user to generate and apply the migration for the final schema (one credential per API, no credential shares); continue once they confirm it is applied

## 2. Dependency

- [x] 2.1 Add `@scalar/openapi-parser` at an exact version (and `yaml`) to `packages/api/package.json`, install it, and verify its `upgrade` imports and upgrades a Swagger 2.0 document

## 3. The API's credential (`openapi-apis`, "Credential")

- [x] 3.1 Write `packages/api/src/v1/openapi/credential.ts`: the cipher binding (purpose `openapi-credential`), the kinds, encrypt and decrypt, and turning a credential into its header or query parameter plus the values to mask
- [x] 3.2 Write `packages/api/tests/v1/openapi/credential.test.ts`: round trip per kind, another owner or purpose doesn't decrypt, a row missing its kind's column is unreadable, `basic` produces the Base64 header and masks user, password and Base64, `query` produces the parameter; verify it passes

## 4. Reading OpenAPI documents (`openapi-apis`)

- [x] 4.1 Write `packages/api/src/v1/openapi/document.ts`: download with 30 s budget and 10 MB cap, redirects as design.md "Downloading safely" says, parse JSON or YAML, upgrade Swagger 2.0 and 3.0, refuse non-OpenAPI with the Spanish reasons, title, version and effective base URL
- [x] 4.2 Write `packages/api/src/v1/openapi/operations.ts`: operation index (methods without `trace`, merged parameters, ids with the `<METHOD> <path>` fallback, order), text and tag filtering, and schema rendering with lazy internal `$ref`s, depth 8, circular and external marks
- [x] 4.3 Write `packages/api/tests/v1/openapi/document.test.ts` with a fake fetch: JSON, YAML, Swagger 2.0 upgrade and base URL, HTML and unsupported versions refused, too large refused, redirects followed without a credential and not with one, query credential in the URL, failure masked, relative server and variables resolved; verify it passes
- [x] 4.4 Write `packages/api/tests/v1/openapi/operations.test.ts`: id fallback, repeated `operationId`, parameter merge, order, filters, circular schema marked, depth cut, external `$ref` unresolved; verify it passes

## 5. APIs procedures and sharing (`openapi-apis`)

- [x] 5.1 Write `packages/api/src/v1/openapi/access.ts`: the feature switch, the caller's own and shared APIs with their credential rows, addresses and status, and the shared-name check
- [x] 5.2 Write `input.ts`, `output.ts`, `handler.ts` and `router.ts` for `v1.openApi.list`, `create`, `update`, `delete`, `refresh`, `operations` and `share`: the credential written with the API in one transaction, kept, replaced part by part or removed on edit, download on create and `specUrl` change refusing on failure, the credential sent only to the base URL's origin, refresh keeping the document and recording the error, base URL required when none is derived, names unique per organization, web-only writes; add `openApi` to `packages/api/src/v1/router.ts`
- [x] 5.3 Write `packages/api/tests/v1/openapi/handler.test.ts`: list with where each credential goes and no secret, shared list without spec URL, invalid credentials refused, create refused on a failed download or a document without servers, the credential stored encrypted in the same transaction and sent only to the same origin, the 401 hint, keeping, replacing part of, adding and removing the credential on edit, refresh failure kept and success with the stored credential, another user's API `NOT_FOUND`, API key forbidden on writes and allowed on `list` and `operations`, sharing conflicts; verify it passes

## 6. Calls and MCP tools (`openapi-calls`, `documentation-mcp`)

- [x] 6.1 Write `packages/api/src/v1/openapi/executor.ts`: resolve the address for the caller, build the request (base URL join, path encoding, repeated query arrays, JSON, form and string bodies), the checks before sending, apply the API's credential, send through `v1/secret/request/send.ts`, mask with `v1/secret/request/mask.ts` as `[credential:<api>]`, record last use
- [x] 6.2 Write `packages/api/src/v1/mcp/tools/openapi.ts` with `apis`, `api_operations`, `api_operation` and `api_call`, add `MCP_OPENAPI_TOOL_NAMES` to `packages/api/src/v1/mcp/setup.ts`, register them with the SSH tools in `packages/api/src/v1/mcp/server.ts` with their instructions line, name them in `/llms.txt`'s guide, and wire the executor in `apps/backend/src/routers/mcp.ts`
- [x] 6.3 Write `packages/api/tests/v1/openapi/executor.test.ts` with a fake fetch: URL building, query credential and masking, echoed token masked, error status as a result, redirect not followed, JSON and form bodies, an API without a credential, every refusal sending nothing, a member calling a shared API with its key; verify it passes
- [x] 6.4 Extend `packages/api/tests/v1/mcp/http.test.ts`, `tests/v1/docs/llm-text.test.ts` and add `tests/v1/mcp/tools/openapi.test.ts`: the tool lists and counts with the secrets feature on and off, the annotations, `api_call` reaching the executor, `apis` without APIs pointing at `/me/apis`, the 100-operation and 100 KB caps; verify they pass

## 7. Frontend `/me/apis`

- [x] 7.1 Add the `profile-apis` surface to `apps/frontend/src/lib/app-surfaces.ts`, the `openApi` icon to `src/lib/icon-registry.ts` and the page `apps/frontend/src/pages/me/apis.astro` with `client:only="react"`; update `tests/unit/lib/app-surfaces.test.ts` and `site-nav.test.ts`
- [x] 7.2 Move `FieldError`, `invalid` and `FormSection` to `components/shared/form/form-parts.tsx` (the SSH and secrets forms use them from there) with `tests/unit/components/form/form-parts.test.tsx`, and the chips and table section of `/me/ssh` to `features/profile/shared`
- [x] 7.3 Build `features/openapi/manage/`: the form model (`model/openapi-forms.ts`, the key in the API form, write-only on edit), the operations filter, the hooks, `ApiFormDialog` with the save's refusal next to it and `ApiOperationsSheet`
- [x] 7.4 Build `features/profile/apis/`: the page without tabs, the table of the user's APIs (status, how the key is sent, refresh, operations, edit, delete) and the read-only table of those shared with them; all copy in Spanish
- [x] 7.5 Write `tests/unit/features/openapi/openapi-forms.test.ts`: problems for a new API and its key, create inputs per kind, an edit that keeps the key and doesn't download again, a new header name alone, a changed kind, removing the key, an unreadable key, the operations filter; verify it passes

## 8. Saving APIs from the MCP (`openapi-calls`, "Saving and deleting APIs")

- [x] 8.1 Move the writes of `handler.ts` to `packages/api/src/v1/openapi/store.ts` (`createApi`, `updateApi`, `refreshApi`, `deleteApi`) and add `saveApiByName` and `deleteApiByName`; the handler calls them
- [x] 8.2 Add `save` and `remove` to the executor, refusals as messages, and the `api_save` and `api_delete` tools with their annotations, names in `MCP_OPENAPI_TOOL_NAMES`, instructions and `/llms.txt` line
- [x] 8.3 Write `packages/api/tests/v1/openapi/store.test.ts` (create needs `specUrl` and the whole key, an existing name is updated keeping the rest, delete by name, the feature switch) and extend the MCP tests for the two tools; verify they pass

## 9. Conventions and validation

- [x] 9.1 Update `.agents/skills/stack` (`references/env.md`, `references/api/mcp.md`, `SKILL.md`) for the API key and tools, and verify every cited path exists
- [x] 9.2 Run `bun run check-types`, Biome and `bun run test` from the repo root and verify all pass
