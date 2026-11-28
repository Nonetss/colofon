## 1. Spike and schema

- [x] 1.1 Spike `ssh2` on Bun 1.4 in the scratchpad (not in the repo): connect with an ed25519 key, an RSA key and a password, read the host key in `hostVerifier`, run a command and read its exit code and a signal, and time one out. Verify all of it works; if any part fails, stop and tell the user before going on (design: the Node child process fallback).
- [x] 1.2 Write the schema for `ssh_credential`, `ssh_credential_share`, `ssh_server`, `ssh_server_group`, `ssh_server_group_member`, `ssh_server_group_share` and `ssh_usage` in `packages/db/src/schema/ssh/` with their relations, as the user asked, without generating the migration. Verify with `bun run check-types` in `packages/db`.

## 2. Shared helpers

- [x] 2.1 Add the optional purpose to `SecretBinding` in `packages/api/src/lib/cipher.ts`, defaulting to `secret`, with tests in `packages/api/tests/lib/cipher.test.ts`: a stored secret still decrypts; a ciphertext encrypted for `ssh-credential` doesn't decrypt as a `secret` of the same id and owner.
- [x] 2.2 Add the SSH masking beside the connection module, on top of `createMasker` from `v1/secret/request/mask.ts` (already generic): the password, the passphrase and every private key line over 16 characters, with tests that each is masked and short key lines aren't.
- [x] 2.3 Delete the caller's credential and group shares with an organization in `v1/my-organization`'s `removeMembership`, and extend its tests to check those deletes.

## 3. SSH credentials API

- [x] 3.1 Add `v1/ssh-credential/` (`input.ts`, `output.ts`, `handler.ts`, `router.ts`, `sharing.ts`) with `list`, `create`, `update`, `delete` and `share`, registered as `sshCredential` in `v1/router.ts`, following `ssh-credentials`: validation and parsing of the key, encryption, the unreadable mark, keeping secret parts on update, `CONFLICT` for the owner's own servers, API keys only for `list`, service-unavailable without the key.
- [x] 3.2 Write `packages/api/tests/v1/ssh-credential/handler.test.ts`: no secret part in any output; an invalid key and an encrypted key without its passphrase are refused; a duplicate name conflicts; another user's id answers `NOT_FOUND`; an API key can list but not create; a change of kind needs the new secret parts; deleting with an own server in use conflicts; deleting with only a member's server in use succeeds; sharing with an organization the owner isn't in answers `NOT_FOUND`; a name already shared with the organization conflicts.

## 4. SSH servers and groups API

- [x] 4.1 Add `v1/ssh-server/` with `list`, `create`, `update`, `delete`, `scanHostKey` and `usage`, registered as `sshServer`, following `ssh-servers`: host and port validation, the credential access check at save and at list time (usable or why not), host key required again when host or port change, the shared list through groups without the credential's name, API keys only for `list`. Keep the store functions (save by name, delete) callable with a user id for the MCP.
- [x] 4.2 Add `v1/ssh-group/` with `list`, `create`, `update`, `delete` and `share`, registered as `sshGroup`: only the owner's servers, whole-list replace, share rules and unique names per organization, with store functions callable with a user id for the MCP.
- [x] 4.3 Write `packages/api/tests/v1/ssh-server/handler.test.ts` and `packages/api/tests/v1/ssh-group/handler.test.ts`: a server with an own credential and with one shared with the owner; another user's unshared credential answers `NOT_FOUND`; a host with a port is refused; changing the host without a new key is refused; a group refuses another user's server; a member sees each server of a shared group with its username and no credential name; usability follows the credential's share; `usage` shows the owner every member's calls and a member only theirs.
- [x] 4.4 Make `v1.secret.purgeUsage` also delete `ssh_usage` rows older than 90 days, keeping its handler key, and test it beside the secrets' purge test.

## 5. Running commands and the MCP

- [x] 5.1 Write the connection module (`packages/api/src/lib/ssh.ts`, beside the cipher): connect with a 10 s timeout, check the host key before authenticating, log in, exec without a terminal, write stdin, cap each stream at 64 KiB, stop at the timeout, read a host key without logging in, and map every failure to a Spanish message without secret parts. Put the client behind an interface the tests replace.
- [x] 5.2 Add the `ssh` execution: resolve `<name>` or `<organization>/<group>/<server>`, check access and the credential, run, mask, record the call in `ssh_usage` and update `last_used_at`. Test with the fake client: a refused call records the reason and connects nothing; a non-zero exit isn't an error; the output and the logged command are masked; a timeout returns partial output; a member of a group's organization can run it without access to the credential; someone outside can't.
- [x] 5.3 Add the server save (upsert by name, keeping what is left out, scanning the host key when none is given on create or a host or port change) and delete, and the group save and delete, to the MCP executor, reusing the handlers' store functions. Test: create scans and stores the key; an update with only the credential keeps the rest; an unreachable host without a key stores nothing; a shared or unknown server can't be saved over or deleted; an unavailable credential is refused; a group with a server that isn't the caller's stores nothing.
- [x] 5.4 Add the seven tools in `v1/mcp/tools/ssh.ts` with their schemas, texts and annotations, register them in `server.ts` and `setup.ts` while the secrets key is set, add the instructions line and pass the access from `apps/backend/src/routers/mcp.ts`. Verify with tests in `packages/api/tests/v1/mcp/tools/ssh.test.ts` (texts, the empty-list hints with the full `/me/ssh` address, the save results showing the fingerprint and that groups are shared on `/me/ssh`, the tool errors) and the tool lists in the MCP tests with the key set and unset.

## 6. Frontend

- [x] 6.1 Add the child surface `profile-ssh` (`/me/ssh`, label «SSH», an icon from the registry) in `apps/frontend/src/lib/app-surfaces.ts` after the secrets, and `pages/me/ssh.astro` mounting the page island with `client:only="react"`. Verify the surface tests still pass.
- [x] 6.2 Build `features/ssh/manage/` after searching `components/ui`, `components/shared` and `features/secrets/manage` for what to reuse: the page with the servers, groups and credentials tabs, the credential form (kind switch, password or key and passphrase, empty secret inputs on edit), the server form (read key button with its fingerprint, credential picker of own and shared ones, link to the credentials tab when there are none), the group form (servers picker), the sharing control on credentials and groups, the shared read-only lists, the usage sheet and the «SSH no está configurado» state. Use TanStack Query with the `v1.sshCredential`, `v1.sshServer` and `v1.sshGroup` keys and invalidate every list a write changes.

## 7. Texts and validation

- [x] 7.1 Describe the seven SSH tools in the `colofon` skill, `llms.txt`'s guide, `.agents/skills/stack/references/api/mcp.md` and `apps/site/src/content/docs/{es,en}/agents.md`, saying what an API key can do with them (run commands, add servers with any credential its user can use); verify the skill tests pass.
- [x] 7.2 Run `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test` from the repo root, and verify that all pass.
