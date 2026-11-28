## Why

Today an agent can call a service's HTTP API through `request` only if it already knows the endpoints, which means documenting them by hand in a content repository. Most services publish an OpenAPI document that already describes every operation and its parameters. Registering that document in Colofón, with the credential the API needs, would let any agent connected to Colofón's MCP discover and call those operations as if they were MCP tools, without installing anything and without seeing the credential.

## What Changes

- New profile section `/me/apis` ("APIs"), for every signed-in user: the list of the user's APIs and, read-only, those shared with them.
- **APIs**: a name, a description, the URL of its OpenAPI document (JSON or YAML; OpenAPI 3.0, 3.1, and Swagger 2.0 upgraded on read), an optional base URL that overrides the document's `servers`, whether it allows writing methods, and **its own API key**, written in the same form. Colofón downloads the document when the API is saved, stores it, and downloads it again when the owner asks. An API is shared directly with the owner's organizations: members call it with its key without seeing it.
- **The API key** lives in its own table (`open_api_credential`, like the SSH credentials apart from the secrets), one row per API at most, never reused by another API: a kind that says where it goes, `bearer` (`Authorization: Bearer`), `header` (a header name plus the key), `query` (a query parameter plus the key) or `basic` (user plus password), encrypted under `SECRETS_ENCRYPTION_KEY` and never shown again.
- New MCP tools, served while the secrets feature is on:
  - `apis`: the APIs the caller can use (own and shared), with their address, what they are for and whether they are usable;
  - `api_operations`: the operations of one API, filtered by text or tag;
  - `api_operation`: one operation's parameters, request body and responses;
  - `api_call`: call one operation by its id with its path, query and header parameters and body. Colofón builds the URL on the API's base URL (the agent can't change the host), applies the credential, refuses writing methods unless the API allows them, follows no redirects, gives up after 30 seconds and masks the credential in the response, as `request` does;
  - `api_save` and `api_delete`: the agent creates, updates and deletes the user's own APIs, **passing the key** like the `env` of the hosted MCP servers (the user accepted that the key then stays in the agent's conversation). Sharing stays web-only.
- The MCP's instructions and tool list grow with these six tools.
- Out of scope: OAuth2 and other interactive auth flows, multipart uploads, following external `$ref`s, a periodic refresh of the documents, a usage log, and sharing APIs from the MCP.

## Capabilities

### New Capabilities

- `openapi-apis`: the APIs a user registers from an OpenAPI document: their shape and their own credential, downloading and reading the document, its operations, managing one's own, sharing with organizations, and the page `/me/apis`.
- `openapi-calls`: the MCP tools `apis`, `api_operations`, `api_operation`, `api_call`, `api_save` and `api_delete`: how a call is built, checked, sent and masked, and how the agent saves and deletes the user's APIs.

### Modified Capabilities

- `documentation-mcp`: the endpoint's instructions mention the new tools, and the tool lists in its scenarios include them while the secrets feature is on.

## Impact

- `packages/db`: new tables for the APIs, their credential (one per API) and their shares (the user generates the migration).
- `packages/api`: a new feature `v1/openapi` (procedures, the credential's encryption, the document reader and the call executor), MCP tools in `v1/mcp/tools/openapi.ts`, reusing the sender and masker of `v1/secret/request` and the cipher of the secrets.
- New dependency: `@scalar/openapi-parser` in `packages/api`, to read, upgrade and resolve the documents.
- `apps/frontend`: a new `features/openapi/manage` (the API form and the operations sheet) and `features/profile/apis` (the page `/me/apis` and its child surface); the form parts the secrets and SSH forms share move to `components/shared/form/form-parts.tsx`, and the chips and table section of `/me/ssh` to `features/profile/shared`.
