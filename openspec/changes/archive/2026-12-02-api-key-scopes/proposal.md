## Why

An API key acts as its whole user today: it reaches everything the user reaches in every organization they belong to, and every tool of the MCP (SSH, secrets, APIs, notices…). A user who belongs to several organizations can't hand an agent a key that only works for one of them, nor a key that reads documentation but can't run SSH commands or send notices.

## What Changes

- Any user can limit an API key, when creating it or later, along two independent axes:
  - **Organizations**: all of them (today's behaviour), or a chosen list; plus whether the key reaches the user's own personal resources. Outside that scope the key sees nothing shared through other organizations, as if the user were not a member of them.
  - **Permissions**: which kinds of action the key may take, from a fixed catalog (reading the documentation is always allowed; managing repositories, editing content, reading notices, sending notices, using secrets, running SSH, managing SSH servers, calling APIs, managing APIs, calling hosted MCP servers, configuring hosted MCP servers, and acting as an admin, the last two only for admins).
- A key with no limits keeps working exactly as today; every existing key is such a key.
- The documentation MCP lists only the tools a key's permissions grant, and its instructions mention only those. A procedure reached over `/rpc` or `/api` with a limited key is refused as `FORBIDDEN` unless it declares a permission the key holds.
- Every access check that goes through organization membership (repositories, secrets, SSH groups and credentials, APIs, hosted MCP servers, notices) narrows to the key's organizations, and the user's own resources are hidden when the key excludes them, unless they are shared with an organization in scope.
- A request carrying an API key stays refused by Better Auth's own endpoints (`/api/auth/*`, already guarded by `lib/auth/api-key-gate.ts`), so a limited key can't create an unlimited one or widen itself.
- The profile's API-key page gains the scope in the creation form, a way to change it later, and a mark on limited keys in the list.

## Capabilities

### New Capabilities

- `api-key-scopes`: the scope model of an API key (organizations, personal resources, permission catalog), how it is stored, and how it is enforced on the MCP, the oRPC procedures, the organization-based access checks and Better Auth's API-key endpoints.

### Modified Capabilities

- `api-key-management`: `v1.apiKey.create` accepts a scope, `v1.apiKey.update` can change a key's scope as well as its name, and `v1.apiKey.list` returns each key's scope.

## Impact

- `packages/api`: `context.ts` (the request's key scope), `index.ts` (key-permission check on `protectedProcedure` and `adminProcedure`), `v1/api-key/*`, the MCP server's tool registration and instructions (`v1/mcp/server/*`), and the access stores that join `member` (`v1/content/repositories`, `v1/secret/access`, `shared/ssh/credential-sharing.ts`, `v1/ssh-server/store`, `v1/openapi/store`, `v1/mcp-server/store`, `v1/notice`), plus the SSH, OpenAPI, secrets and hosted executors.
- `packages/auth`: the API-key plugin's `enableMetadata`, where the scope is stored.
- `apps/backend`: `routers/mcp.ts` passes the key scope to the executors.
- `apps/frontend`: `features/api-keys/manage` and `features/profile/api-keys`.
- No database migration: the scope goes in the `apikey` table's existing `metadata` column.
