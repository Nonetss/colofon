## Context

See proposal.md for the motivation. Three pieces already exist and shape this design:

- **SSH** (`ssh-credentials`, `ssh-servers`): a credential table encrypted under `SECRETS_ENCRYPTION_KEY` (`#lib/cipher`, bound to the row, its owner and a purpose) and sharing through organizations (`#shared/organization-shares`). The user asked for the API keys to live in their own table like these, not in the secrets, but **one per API and entered in the API's own form**: each endpoint has its own key, so a separate list of reusable credentials only gets in the way.
- **`request`** (`v1/secret/request/`): `send.ts` sends with no redirects, a time budget and a body cap; `mask.ts` masks values and their encodings. Both take plain values and know nothing about secrets.
- **Hosted MCP tools** (`v1/mcp/tools/hosted.ts`): a list tool, a describe tool and a call tool with an address `<name>` or `<organization>/<name>`, bound to the caller by an executor.

## Goals / Non-Goals

**Goals:**
- Reuse the cipher (bound to row, owner and purpose), the unreadable state, web-only writes and the `request` sender and masker without copying them.
- Keep the agent's context small with large documents: list and filter first, describe one operation on demand, never one MCP tool per operation.

**Non-Goals:**
- Validating request bodies against the document's schemas: the service validates them and its error comes back as a result.
- Serving each operation as its own MCP tool, or exposing the APIs through the hosted MCP runner.

## Decisions

### Tables

`packages/db/src/schema/openapi/` with three tables:

- `open_api`: `id`, `userId`, `name`, `description`, `specUrl`, `baseUrl` (nullable), `allowWrite`, `document` (`jsonb`, the stored OpenAPI 3 document after upgrade), `title`, `version`, `serverUrl` (the effective base URL derived from the document, nullable), `operationCount`, `fetchedAt`, `fetchError`, `fetchErrorAt`, `lastUsedAt`, dates; unique `(userId, name)`.
- `open_api_credential`: `id`, `apiId` (unique, cascade with its API), `userId` (the API's owner, which the ciphertext is bound to), `kind` (`bearer` | `header` | `query` | `basic`), `headerName`, `paramName`, `username` (plain parts, nullable by kind), `ciphertext`, dates.
- `open_api_share`: `(apiId, organizationId)`.

Whether an API needs a key is whether it has a credential row; there is no `auth` column to keep in step. A credential has no name, description or shares of its own: sharing the API shares it, and deleting the API deletes it.

The schema change and its migration are the user's: the tasks stop after editing the schema and wait for them.

### Storing the document, not re-downloading it

The upgraded document is stored in `jsonb` when it is downloaded and read from the row on every tool call. Downloading on each call would make every call depend on the document's host and slow. The operation index is rebuilt from the stored document on each call: indexing a few hundred operations takes milliseconds, so no in-process cache is kept.

Alternative considered: storing only the URL and caching in memory. Rejected: a restart or the host being down would leave the API without operations.

### Reading the document: `@scalar/openapi-parser`

It upgrades Swagger 2.0 and OpenAPI 3.0 to 3.1 (Swagger's `host`, `basePath` and `schemes` become `servers`). We use only its `upgrade`, on a document we parse ourselves (`JSON.parse`, else `yaml`), so reading a document never makes a second request. References are resolved lazily when an operation is described (`api_operation`), walking JSON pointers with a depth limit and a set of visited references to mark circular ones, instead of storing a fully dereferenced (possibly circular) object in `jsonb`.

Alternative: `@apidevtools/swagger-parser`. Rejected: it follows external references over the network by default and doesn't upgrade 2.0.

### Credential application

A credential becomes a list of headers or query parameters plus the values to mask: `bearer` → `authorization: Bearer <token>`; `header` → `<headerName>: <value>`; `query` → `<paramName>=<value>`; `basic` → `authorization: Basic base64(user:password)`, masking the password, the username and the Base64, all as `[credential:<api name>]`. It lives in `v1/openapi/credential.ts` beside the cipher binding (purpose `openapi-credential`). An edit merges with the stored credential the way the SSH credentials do: omitted secret parts keep the stored ones, a changed kind needs them all, and `null` removes the credential.

### Package layout

- `v1/openapi/`: the procedures (`input/output/handler/router`), `store.ts` (create, update, refresh and delete, and `saveApiByName`/`deleteApiByName`, shared by the procedures and the MCP's `api_save` and `api_delete`, as `ssh-server/store.ts` is), `credential.ts` (cipher binding, kinds, applying a credential), `document.ts` (download, parse, upgrade, effective base URL), `operations.ts` (operation index, ids, filtering, schema rendering), `access.ts` (which APIs a caller can use, by which address, with which credential row), `executor.ts` (builds, checks and sends a call, bound to the caller, with no procedure, like `v1/mcp-server/executor.ts`).
- `v1/mcp/tools/openapi.ts`: the six tools; their names go in a new `MCP_OPENAPI_TOOL_NAMES` in `v1/mcp/setup.ts`, registered under the same switch as the SSH tools.

### Downloading safely

The download reuses `send.ts`'s budget and cap (30 s, 10 MB) with its own redirect handling: manual redirects, at most five, and none when the credential is attached. The credential is attached only when the spec's origin equals the effective base URL's origin, which is computed from `baseUrl` when set (or, on a refresh, from the stored document's server); when `baseUrl` is unset the origin is only known after reading the document, so a credential is never attached to a first download without a `baseUrl`. If that download returns 401 or 403, the error tells the owner to set the base URL so the credential can be sent.

### Address and usable state

Addresses follow `ssh-servers`: `<name>` for own APIs, `<organization>/<name>` for shared ones. An API is usable unless its credential can't be decrypted (`credential-unreadable`); with one key per API there is no credential that can be deleted or unshared from under it.

### Frontend

`apps/frontend/src/features/openapi/manage/` holds the API form (with its key in it) and the operations sheet; `features/profile/apis/` the page, one table of the user's APIs and one of those shared with them, no tabs; page `apps/frontend/src/pages/me/apis.astro` and a child surface `/me/apis` in `src/lib/app-surfaces.ts`. The operations sheet uses `v1.openApi.operations` and filters on the client. `FieldError`, `invalid` and `FormSection`, until now copied in the secrets form and kept in `features/ssh/manage`, move to `components/shared/form/form-parts.tsx` as their third consumer arrives; the chips and table section of `/me/ssh` move to the domain-local `features/profile/shared`.

## Risks / Trade-offs

- [A document's descriptions can carry prompt-injection text] → the tools say that the document is third-party data, as the hosted MCP tools do, and the instructions repeat it.
- [`allowWrite` is per API, not per operation] → enough for a first version; a read-only API is the default.
- [Huge documents (tens of MB, thousands of operations)] → 10 MB cap on download, at most 100 operations per `api_operations` answer, 100 KB per `api_operation` answer, schema depth 8.
- [Any signed-in user can make Colofón reach private addresses] → the same as secrets and SSH today, which accept private addresses on purpose; the requests only go to the API's base URL origin.
- [`@scalar/openapi-parser` is pre-1.0 and its API changes between minor versions] → pin an exact version and keep its use behind `document.ts`.

## Migration Plan

New tables only; nothing existing changes. The user generates and applies the migration after the schema is written. Rollback is dropping the three tables; the feature has no other state.
