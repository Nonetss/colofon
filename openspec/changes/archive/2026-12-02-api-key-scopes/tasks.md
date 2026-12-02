## 1. Scope model and resolution

- [x] 1.1 Add the key-scope module in `packages/api` (permission catalog, zod schema for `metadata.scope`, parsing that fails closed, the request's key and `Viewer` types, `viewerOf(context)`); verify with unit tests for unlimited, limited, missing and malformed values
- [x] 1.2 Load `context.apiKey` in `createContext` from the key row by session id when `x-api-key` is present, absent otherwise and in cron contexts; verify with a unit test of the loader
- [x] 1.3 Check that `x-api-key` requests are refused on Better Auth's endpoints (already done by `lib/auth/api-key-gate.ts`) and enable the plugin's `enableMetadata`

## 2. API-key procedures

- [x] 2.1 Extend `v1.apiKey.create` input and output with the scope, writing the scope into `metadata` through `auth.api`; reject unknown organizations and admin-only permissions for non-admins as `BAD_REQUEST`; verify with handler tests
- [x] 2.2 Make `v1.apiKey.update` take an optional name and an optional scope, checking ownership first (`NOT_FOUND` for another user's key) and keeping value and expiry; return the scope from `list`; verify with handler tests

## 3. Procedure permissions

- [x] 3.1 Add the `keyAccess` meta and check it in `requireAuth`, `requireAdmin` and `requirePermission` for limited keys (deny without meta, `admin` for admin procedures); verify with builder unit tests
- [x] 3.2 Tag every key-reachable `v1` procedure with its `keyAccess` (`docs` for the documentation reads, the catalog permission for the rest) and add the router snapshot test listing each one with its meta; verify `bun run test` passes

## 4. Organization and personal scope in the stores

- [x] 4.1 Switch the repository stores (`v1/content/repositories/store.ts`, `editing.ts`) to `Viewer`; verify with tests for a key limited to one of two organizations, `personal` off, and site repositories
- [x] 4.2 Switch secrets (`v1/secret/access/sharing.ts`, `secret/request/execute.ts`) to `Viewer`; verify with the same test shapes
- [x] 4.3 Switch SSH (`shared/ssh/credential-sharing.ts`, `v1/ssh-server/store/access.ts`, `v1/ssh-group/store/groups.ts`, the SSH executor) to `Viewer`; verify with tests
- [x] 4.4 Switch APIs (`v1/openapi/store/access.ts`, `apis.ts`, the OpenAPI executor) and hosted MCP servers (`v1/mcp-server/store/access.ts`, the hosted executor) to `Viewer`; verify with tests
- [x] 4.5 Switch notices (`v1/notice/handler.ts`, `resource.ts`, the organizations a notice can target) to `Viewer`; verify that a key limited to A can't notify B and only takes notices within scope

## 5. Documentation MCP

- [x] 5.1 Pass the key's permissions into `McpScope`, register only the granted tools through one tool-to-permission table and make `instructions()` describe only the granted tools; verify with tests on `tools/list` for a documentation-only key, a key without SSH and a key with `notices:read` only
- [x] 5.2 In `apps/backend/src/routers/mcp.ts`, build the executors with the request's `Viewer`, use `context.apiKey.id` for the usage logs and answer `/mcp/notices` with no notices for a key without `notices:read`; verify with `check-types`

## 6. Frontend

- [x] 6.1 Add the «Alcance» section to the creation dialog (organizations, «Mis recursos personales», permission checklist grouped by area, admin-only permissions shown to admins), unlimited by default; search for an existing organization picker first; verify with model tests and `check-types`
- [x] 6.2 Turn the rename dialog into an edit dialog for name and scope, and mark limited keys in the profile list with a «Limitada» badge and a line summarising the scope; verify with model tests and `check-types`

## 7. Conventions and validation

- [x] 7.1 Update the `stack` skill reference that describes the procedure builders with `keyAccess` and the `Viewer` rule, and the `colofon` skill's description of API keys; verify cited paths exist
- [x] 7.2 Run `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test`; all pass
