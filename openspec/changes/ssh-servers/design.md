## Context

The secrets (`secret-management`, `secret-sharing`, `secret-requests`) and the git credentials (`git-credentials`) already solve the parts this change needs apart from SSH itself: values encrypted with AES-256-GCM under `SECRETS_ENCRYPTION_KEY` (`packages/api/src/lib/cipher.ts`), a whole-list share with organizations that ends when a membership ends (`v1/secret/sharing.ts`), a usage log with keyset pagination purged by the `v1.secret.purgeUsage` cron, procedures that refuse API keys for anything but listing, and MCP tools served only while the key is set (`v1/mcp/tools/secrets.ts`). The user wants the SSH credentials kept apart from the secrets, in their own tables and their own page. See proposal.md for the why.

## Goals / Non-Goals

**Goals:**

- Run one non-interactive command per MCP call on a server the caller can use, with the platform holding the credential.
- Credentials, servers and groups as separate things; credentials and groups shareable, with a group's share granting the use of each server's credential on that server only.
- Reuse the secrets' cipher, sharing rules, log shape and purge job instead of writing parallel versions.

**Non-Goals:**

- A terminal in the browser, or any session that lasts across calls (`cd`, environment variables, background jobs).
- File transfer (SFTP or SCP), port forwarding, jump hosts or agent forwarding.
- Restricting which commands an agent may run on a server. A per-server allow-list may come later; until then a server's owner decides by choosing what the credential's user may do on the machine.
- SSH certificates and keyboard-interactive login.

## Decisions

### Six tables plus a log, apart from `secret`

`ssh_credential` (owner, name, description, username, kind, the public key's fingerprint for a `key` credential, `ciphertext` with the password, or the private key and passphrase), `ssh_credential_share`, `ssh_server` (owner, name, description, host, port, host key algorithm and fingerprint, `credential_id` nullable with `ON DELETE SET NULL`, `last_used_at`), `ssh_server_group` (owner, name, description), `ssh_server_group_member` (group, server) and `ssh_server_group_share`, and `ssh_usage`, which snapshots the server's name and owner so the owner keeps reading the log after a rename or delete. The share tables have the same shape as `secret_share`.

- *Alternative:* store credentials as secrets with a `kind`. Rejected by the user: the secrets stay the secrets, in their own page.
- *Alternative:* one table with the server and its credential together. Rejected because one key usually opens several machines, and rotating it should be a single edit.

The schema and migration are the user's to generate: the agent writes the schema change only when the user asks, and never the migration.

### Who may use which credential

A server's credential is checked at use time, not only on save: it must be the server owner's own, or shared with an organization the server's owner and the credential's owner both still belong to. Sharing a group then extends that use to the group's organizations, for each server in it. The check runs every time `ssh` connects and `list` computes "usable", so an ended share takes effect on the next call without rewriting rows. `ON DELETE SET NULL` covers the credential being deleted; the owner's own servers block that delete (`CONFLICT`) so an owner never loses access to their own machine by accident.

### Groups are the only unit of sharing; shared servers are addressed through them

A member reaches a server only through a group shared with one of their organizations, so the address is `<organization>/<group>/<server>`. Group names are unique among the groups shared with one organization (as secret names are) and server names are unique per owner, so the address is unique without checking server names across owners each time a server is added to a group. A server in two groups shared with the same organization has two addresses, as a secret shared through two organizations has two prefixes.

- *Alternative:* keep sharing single servers as well. Rejected by the user: one way to share is simpler, and a one-server group does the same.
- *Alternative:* `<organization>/<server>`. Rejected: adding a server to a shared group, renaming a server or sharing a group would each have to check every other owner's server names in that organization.

When a membership ends, `v1/my-organization`'s `removeMembership` also deletes the owner's credential and group shares with that organization, as it does for secrets; the access queries join both memberships anyway, so a membership ended by another path hides them at once.

### Encryption binding per table

`cipher.ts` binds a ciphertext to `secret:<id>:<owner>`. The SSH credentials get their own prefix (`ssh-credential:<id>:<owner>`) through an optional purpose in `SecretBinding`, defaulting to `secret` so stored secrets and git credentials still decrypt. A ciphertext copied from one table into another then fails to decrypt instead of being used.

### SSH client: the `ssh2` package, run in the backend

`ssh2` is pure JavaScript (its native parts are optional), supports password and key login, host key verification through a callback, exec with exit codes and signals, and timeouts. It runs in the backend process, which already decrypts secrets for `request`. The first task is a spike that connects from Bun 1.4 with ed25519 and RSA keys and with a password, because Bun's `node:crypto` coverage decides whether this works.

- *Alternative:* spawn the system `ssh` binary. Rejected: passwords would need `sshpass`, keys would have to be written to disk, and the host key check would go through a `known_hosts` file.
- *Alternative:* run it in `apps/mcp-runner`. Rejected: the runner is meant for third-party MCP processes, holds no secrets and has no database; sending it decrypted credentials adds a hop with no isolation gain.
- *Fallback* if the spike fails on Bun: a small Node child process for the connection only, decided before any other task starts.

### Host key: read, confirm, store the fingerprint

`scanHostKey` opens a connection, takes the key from `ssh2`'s `hostVerifier` and closes it before authenticating. Only the algorithm and the SHA-256 fingerprint are stored, which is all the check needs. Every connection verifies in `hostVerifier`, so the credential never reaches a server whose key changed.

Through the MCP, `ssh_save_server` without a `hostKey` trusts the key the server presents at that moment (trust on first use) and returns its fingerprint, so the agent can show it to the user. The web form keeps the explicit read-and-confirm step. Both write the same columns.

### Limits and masking

Each `ssh` call is its own connection: no pool, no reuse, so no state leaks between callers sharing a server. Output is read up to 64 KiB per stream and then dropped while the command keeps running. Masking replaces the password, the passphrase and every line of the private key longer than 16 characters, using the existing masking helper from `v1/secret/request/mask.ts`, generalised to take the values to hide. The command is logged with the same masking, cut to 1000 characters; stdin and output are never logged.

### Server management through the MCP, credentials only in the web

The agent can save and delete the caller's own servers and groups, but not credentials or shares, following the precedent of `mcp_save_config`: the MCP tools call the handler's store functions with the API key's user, while the `v1.sshServer` procedures that write keep requiring a browser session, so a key can't use them over REST or RPC. Credentials stay out of the MCP so a password or private key never enters the agent's conversation; sharing stays out so a key can't widen who reaches a machine. `ssh_save_server` and `ssh_save_group` are upserts by name, which matches how an agent refers to servers and spares it ids.

### API and frontend

Three features under `packages/api/src/v1/`: `ssh-credential` (`v1.sshCredential.*`), `ssh-server` (`v1.sshServer.*`, including `scanHostKey` and `usage`) and `ssh-group` (`v1.sshGroup.*`). Their sharing queries mirror `v1/secret/sharing.ts` table by table, on top of the helpers already shared in `#shared/organization-shares`; a generic version over Drizzle tables would need casts the code style forbids. The connection and the access resolution live in `v1/ssh-server/` and the seven tools in `v1/mcp/tools/ssh.ts`. The purge job keeps its handler key `v1.secret.purgeUsage` (stored in `cron_job`) and also deletes old `ssh_usage` rows.

The frontend gets `features/ssh/` with one `manage` slice holding the three tabs, and `/me/ssh` as a new child of the profile surface in `lib/app-surfaces.ts`. Forms, the sharing control and the shared-items list follow `features/secrets/manage`, reusing what it already has.

## Risks / Trade-offs

- [An API key becomes a remote shell on every server its user can use, including those of shared groups] → Managing servers and credentials needs a browser session; every call is logged for the server's owner; the page and the tool description say so; an owner can limit what the credential's user may do on the machine.
- [The backend opens SSH connections to any host a user types, internal ones included] → Same stance as the secrets, which already accept private addresses. A connection only reaches a host whose key the owner confirmed, and only with credentials the owner saved; it is not a general port scanner, though `scanHostKey` does tell whether an SSH server answers at a host and port.
- [`ssh2` on Bun may lack a cipher or key exchange some servers need] → The spike tests the common algorithms; the error a failed handshake gives names the algorithm so the owner can see why.
- [Long commands hold a backend connection open for up to 600 s] → Hard cap on the timeout and output size; each call is independent so a slow one doesn't block others.
- [A command printing a secret in an unexpected encoding (Base64 of the password) isn't masked] → Accepted, as with `request`: the masking covers the literal values, and the log never keeps output.

## Migration Plan

1. The user generates and applies the migration for the new tables.
2. Deploy: the feature appears only with `SECRETS_ENCRYPTION_KEY` set, which existing installations with secrets already have.
3. Rollback: hide the page and the tools by reverting the code; the tables can stay empty or be dropped by a later migration.
