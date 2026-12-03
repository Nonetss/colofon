## Why

A key limited to some organizations could still keep its user's personal resources, so it reached more than those organizations allow: a repository its user owns but shares with the organization read-only could be edited with it. Even without personal resources, being the owner was enough to edit, and so was an edit share with an organization outside the key's scope.

## What Changes

- Only a key of every organization may have personal resources. A key limited to a list of organizations is stored, and read, without them; keys already stored with both are narrowed.
- A key without personal resources edits its user's repository only through a share with edit permission to an organization it reaches. Edit shares outside its scope grant nothing.
- The key scope form disables the personal-resources option while the key is limited to organizations, and says why.

## Capabilities

### Modified Capabilities

- `api-key-scopes`: a key limited to organizations acts as a member of them.

## Impact

- `packages/api`: `shared/api-keys/scope.ts`, `v1/api-key/handler.ts`, `v1/content/repositories/editing.ts`, `v1/content/methods/shared.ts`, `v1/content-editing/handler.ts`.
- `apps/frontend`: `features/api-keys/manage`.
- No database migration.
