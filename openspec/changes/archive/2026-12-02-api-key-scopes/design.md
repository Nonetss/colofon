## Context

See proposal.md for the why. Today:

- Better Auth's API-key plugin runs with `enableSessionForAPIKeys`: an `x-api-key` header becomes a session whose id is the key's id. `createContext` (`packages/api/src/context.ts`) only carries `user` and `session`; nothing downstream knows which key, if any, made the request, except `apps/backend/src/routers/mcp.ts`, which derives the key id for the usage logs.
- The `apikey` table already has `permissions` (Better Auth's `Record<string, string[]>`, server-only: settable only by `auth.api` calls made without headers, with `userId`) and `metadata` (free JSON) columns, both unused.
- Keys reach the app three ways: the documentation MCP (`/mcp`, `/mcp/notices`), the oRPC procedures over `/rpc` and `/api` (`protectedProcedure`, `adminProcedure`, `permissionProcedure`; `sessionProcedure` and `adminSessionProcedure` already refuse keys), and the frontend's Markdown routes, which read through `v1.docs`.
- The MCP's tools are registered by family in `packages/api/src/v1/mcp/server/register/*`, from `createDocsMcpServer`. Some tools go through router procedures; others through executors built in the backend with only `userId` (`createSshExecutor`, `createOpenApiExecutor`, `executeRequest`, `createHostedExecutor`).
- Organization access is checked where each store joins `member` by `userId`: `v1/content/repositories/store.ts` and `editing.ts`, `v1/secret/access/sharing.ts`, `shared/ssh/credential-sharing.ts`, `v1/ssh-server/store/access.ts`, `v1/ssh-group/store/groups.ts`, `v1/openapi/store/access.ts`, `v1/mcp-server/store/access.ts`, `v1/notice/handler.ts` and `resource.ts`, `shared/organizations/shares.ts`. Own resources are matched by owner id in the same stores.

## Goals / Non-Goals

**Goals:**

- One place resolves a request's key scope, and everything else receives it already resolved.
- Deny by default for limited keys: a procedure or tool nobody tagged is refused, not silently allowed.
- Unlimited keys (all existing ones) pay at most one extra indexed read per request and behave the same.

**Non-Goals:**

- Admins creating or limiting keys for other users, and showing scopes on `/admin/api-keys`.
- Preset roles ("solo lectura", "completo") in the form; the permission list is the role. They can be added later in the frontend only.
- Per-resource grants (one SSH group, one API) inside an organization.
- Limiting browser sessions.

## Decisions

### Storage: the whole scope in `metadata`

`metadata` holds `{ scope: { organizations: string[] | null, personal: boolean, permissions: string[] | null } }`, the permission ids of the spec (`ssh:run`); `null` means all, and a missing `scope` means an unlimited key. It is parsed with one zod schema (`packages/api/src/shared/api-keys/scope.ts`), and anything unparseable is treated as a documentation-only key with no organizations and no personal resources (fail closed). The plugin runs with `enableMetadata: true`.

Writes go through `auth.api.createApiKey` / `updateApiKey` with the browser session's headers, as before, so Better Auth keeps answering `NOT_FOUND` for another user's key.

Alternatives considered: Better Auth's `permissions` column for the permissions, which it only lets the server write (calls without headers, ownership checked by hand) for no gain, since keys never reach Better Auth's routes; and a new `api_key_scope` table, which needs a migration.

### Resolution: `context.apiKey`

`createContext` adds an optional `apiKey: { id, scope }`. When the request has `x-api-key` and a session, it reads the key row by `session.id` (the plugin sets the session id to the key id) and parses its scope; otherwise it is absent, as in cron contexts. `routers/mcp.ts` uses `apiKeyIdOf(context)` instead of its own helper.

### Procedures: a key-permission meta checked in the auth middlewares

A new meta, `keyAccess("ssh:run")` or `keyAccess("docs")`, declares what a procedure needs from a key. `requireAuth` and `requireAdmin` (and `requirePermission`) read the procedure's meta from the middleware options and, for a limited key, refuse as `FORBIDDEN` unless the meta is `docs` or a permission the key holds; `adminProcedure` requires `admin` instead. No meta means refused for limited keys. `tests/v1/key-access.test.ts` pins the meta of every procedure the MCP's tools call.

Alternative considered: one builder per permission (`keyProcedure("ssh:run")`). Rejected: it multiplies builders by the existing access kinds (`protected`, `admin`, `permission`).

### Organization scope: a `Viewer` passed to the access stores

The stores that find what is shared take a `Viewer` (or a bare user id, which reads with no key): `{ userId, organizations: string[] | null, personal: boolean }`, built from the context with `viewerOf(context)`. Each `member` join goes through `viewerMembership`, adding `organizationId IN (organizations)` when the list is not null, and a viewer that reaches no organization gets nothing without a query. With `personal` off, the own-resource branch is dropped and the shared query stops excluding the user's own (`notOwnedBy`), so the user's resources shared with an organization in scope come through it, addressed as `<organization>/…`. Lists of own resources go through `ownRowsOf`. The executors built in `routers/mcp.ts` receive the same `Viewer`. Site repositories (owner `null`) stay visible.

Alternative considered: hiding organizations by filtering `member` rows in one place (a view or AsyncLocalStorage). Rejected: the joins are written per store with Drizzle, and an implicit global would make the stores' behaviour depend on hidden request state, against the repo's explicit-context style.

### MCP: register only granted tools

`McpScope` gains the key's permissions. `keepGrantedTools` (`server/permissions.ts`) wraps `registerTool`, as `hideQueryErrors` does, and skips every tool whose permission (`TOOL_PERMISSIONS`) the key lacks; the documentation tools need none and a tool in neither list is never served to a limited key. Each paragraph of the instructions carries the permissions of the tools it describes and is kept when one is allowed. Procedures behind the tools still check their own meta, so the procedure check is the backstop.

Alternative considered: splitting each `register/*.ts` into use and manage halves. Rejected: one table keeps the tool-to-permission map in one place and needs no change to the registrations.

### Better Auth endpoints

Already in place: `lib/auth/api-key-gate.ts` refuses every `/api/auth/*` request carrying `x-api-key` except reading its session, so a key can't create another key or rewrite its own metadata.

### Frontend

The creation dialog (`features/api-keys/manage/components/api-key-form-dialog.tsx`) gains the scope fields (`api-key-scope-fields.tsx`): «Todas mis organizaciones» or a checklist of the user's organizations (`CheckboxRow`, the list from `useMyOrganizationsList`), «Incluir mis recursos personales», and «Todos los permisos» or the permission checklist grouped by area, unlimited by default. The rename dialog becomes `api-key-edit-dialog.tsx`, for name and scope. The list shows a «Limitada» badge and a line summarising organizations and permissions (`model/scope.ts`). The page receives `isAdmin` from Astro to offer the admin-only permissions.

## Risks / Trade-offs

- [A store keeps joining `member` by `userId` and misses the scope] → the `Viewer` replaces `userId` in the stores' signatures, so the compiler finds every caller; tests per store cover a key limited to one of two organizations.
- [A new procedure forgets `keyAccess`] → it is refused to limited keys (fail closed) and appears in the router snapshot test.
- [Extra query per keyed request] → one primary-key read of `apikey`; unlimited keys could skip it later if needed.
- [Scope changes while an MCP client is connected] → the MCP is stateless and rebuilt per request, so the next request uses the new scope; the client's cached tool list may show a removed tool until it reconnects, and calling it fails.

## Migration Plan

No data migration: existing keys have `null` permissions and no `scope` in `metadata`, which reads as unlimited. Rollback is reverting the code; scopes written meanwhile are ignored by the old code (keys go back to full access).
