## Why

An agent connected to Colofón's MCP can already call a service's HTTP API with the user's secrets, but it can't reach a machine that is only managed over SSH. Users want to give their agent a list of servers it may run commands on, with the credentials kept in the platform and never shown to the agent.

## What Changes

- **SSH credentials**: a user saves named credentials to log in over SSH, either a username and password or a username and private key (with its passphrase when it has one). The secret parts are encrypted with the secrets' key and never returned.
- **SSH servers**: a user defines named servers (host, port, the server's host key) and picks the credential each one logs in with: one of their own, or one shared with them through an organization.
- **Server groups**: a user gathers their servers in named groups; a server can be in several.
- **Sharing like the secrets**: credentials and groups can be shared with the organizations the owner belongs to. A server on its own is never shared: to share one server, put it in a group.
  - Sharing a **credential** lets the members use it on their own servers, without seeing it.
  - Sharing a **group** lets the members' agents run commands on every server in it, including those added later, with each server's credential, even when that credential isn't shared with them. They can't see the credential or use it on any other server.
- **A new page, `/me/ssh`**, separate from `/me/secrets`, with three tabs: servers, groups and credentials. Each tab lists the user's own items and, read-only, the ones shared with them.
- **New MCP tools**: `ssh_servers` and `ssh_credentials` list what the caller can use; `ssh_save_server`, `ssh_delete_server`, `ssh_save_group` and `ssh_delete_group` let the agent create, change and delete the user's own servers (reading the server's host key itself when none is given) and groups; and `ssh` runs one command on a server and returns its output and exit code, with the credential's secrets masked. Every `ssh` call is recorded in a usage log that the server's owner can read.
- **What stays in the web**: creating and editing credentials, so a password or private key never passes through the agent's conversation, and sharing groups and credentials with organizations.
- The feature is on only while `SECRETS_ENCRYPTION_KEY` is set, like the secrets and git credentials.
- **Security consequence:** whoever holds an API key of a user, or of a member of an organization a group is shared with, can run any command on that server, as the credential's user, and an API key can add servers that use any credential its user can use. The backend also starts making outgoing SSH connections, to whatever hosts users enter.

## Capabilities

### New Capabilities

- `ssh-credentials`: a user's SSH credentials, how they are stored and encrypted, managing and sharing them, and their tab on `/me/ssh`.
- `ssh-servers`: a user's SSH servers, their host key, the credential each one uses, server groups and sharing them, who may use each server, and the servers and groups tabs on `/me/ssh`.
- `ssh-commands`: the MCP's SSH tools: listing servers, groups and credentials, managing the caller's own servers and groups, running a command (limits, masking) and the usage log.

### Modified Capabilities

- `documentation-mcp`: the server serves the seven SSH tools while the secrets key is set, mentions them in its instructions, and declares `ssh` and the four that save and delete as not read-only.
- `web-navigation`: the profile section gains the `/me/ssh` page.

## Impact

- `packages/db/src/schema/`: new tables for credentials, servers, groups, their members and shares, and the usage log. **This needs a migration that the user generates.**
- `packages/api/src/v1/`: new `ssh-credential`, `ssh-server` and `ssh-group` features, the share cleanup when a membership ends in `v1/my-organization`, and the tools in `v1/mcp/` (`server.ts`, `setup.ts`, a new `tools/ssh.ts`) plus `apps/backend/src/routers/mcp.ts`.
- The existing purge cron for the secrets' usage log also purges the SSH log.
- A new dependency in `packages/api`: an SSH client library that runs on Bun (see design).
- `apps/frontend`: a new `features/ssh/` slice, the `/me/ssh` page and a child surface in `lib/app-surfaces.ts`.
- The backend container needs outgoing access to the servers' hosts and ports.
- Texts that list the MCP tools: the `colofon` skill, `llms.txt`'s guide, the `stack` MCP reference and the site's agent docs.
