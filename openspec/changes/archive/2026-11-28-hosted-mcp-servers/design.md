## Context

See proposal.md for the motivation. What the design builds on:

- The documentation MCP (`packages/api/src/v1/mcp/`) is stateless: one server per request, built with the caller's router client. Its tools read through procedures. The one exception is `request`, an executor bound to the caller, so the MCP isn't exposed as a REST proxy (`stack` skill, `references/api/mcp.md`).
- Secrets and repositories are already shared with organizations: `src/v1/secret/sharing.ts` (a share counts while both the owner and the caller are members) and `src/shared/organization-shares.ts` (which of the chosen organizations the owner may share with). On the frontend, `features/profile/organizations/components/sharing-field.tsx` is the organization picker the secret and repository dialogs use.
- `adminProcedure` accepts API keys and `sessionProcedure` doesn't check the role. Nothing today is both session-only and admin-only.
- The backend image is `oven/bun:slim` with `git`, without Python or Node, and its environment holds `DATABASE_URL` and `SECRETS_ENCRYPTION_KEY`.
- `@modelcontextprotocol/client` 2.3.1 is already in the lockfile, and it has the stdio transport.

## Goals / Non-Goals

**Goals:**
- Run any stdio MCP server an admin configures, without touching the compose file or redeploying.
- Keep the backend's variables away from the hosted processes.
- One Colofón connection gives an agent every hosted server its user can use.

**Non-Goals:**
- Remote servers (`type: http`/`sse`, `url`), OAuth, or a credential per member.
- Isolating processes from each other inside the runner (separate users, containers, egress filtering) and resource limits per process.
- A usage table like `secret_usage`. Calls go to the structured log.
- A screen for non-admins listing the servers shared with them. Their agent sees them with `mcp_servers`.
- Documentation under `docs/`.

## Decisions

### One runner service that spawns child processes

The runner is `apps/mcp-runner`, a new Bun workspace. It keeps a pool of child processes in memory, one per server id, each connected through the SDK's `StdioClientTransport` with an MCP `Client`. The pool lives on `globalThis`, like `createMcpHandler`, so `bun --hot` doesn't orphan the processes.

- *Alternative: a container per server through the Docker API.* It isolates better, but the runner would need the Docker socket, which is root on the host, and lifecycle code for containers. The user rejected it: installing a server must not mean touching the deployment.
- *Alternative: spawn the processes from the backend.* It is simpler, but the processes could read `DATABASE_URL` and `SECRETS_ENCRYPTION_KEY` (from `/proc/<pid>/environ` or by connecting to the database), and the backend image would need Python and Node.

### The runner knows nothing but what the backend sends

The runner has no database and no notion of users or organizations. Each request carries `{ id, revision, command, args, env }`. The `revision` is a SHA-256 of the canonical JSON of `command`, `args` and `env`, computed by the backend and never stored. A revision different from the running process's means restart. Access checks, addresses and sharing all happen in the backend. The runner only trusts the bearer `MCP_RUNNER_TOKEN`.

The API is a small set of JSON endpoints on Hono: `POST /servers/:id/tools`, `POST /servers/:id/call`, `POST /servers/:id/stop`, `POST /states` (`{ ids }` → the state of each) and `GET /health`. It is not an MCP endpoint per server. The backend is the only client and needs only tool listing and calling, so a JSON API is easier to test than proxying a stateful protocol.

### The process environment is built from scratch

The child's environment is `PATH` (the image's), `HOME` and the current directory set to `<data>/servers/<id>`, `UV_CACHE_DIR=<data>/cache/uv`, `UV_PYTHON_INSTALL_DIR=<data>/python`, `npm_config_cache=<data>/cache/npm`, and then the server's `env`. Nothing is inherited from the runner's own environment. `<data>` is `apps/mcp-runner/.data` (gitignored in native dev, the `mcp_data` volume in compose). The SDK's transport is created with `stderr: "pipe"`, and a ring buffer keeps the last 100 lines.

### Compose passes the runner its token, not the `.env`

In every compose file the runner gets `MCP_RUNNER_TOKEN: ${MCP_RUNNER_TOKEN}` in `environment` instead of `env_file: .env`. In `compose.yml` and `compose.prod.yml` it is also only on a network it shares with the backend (`mcp`), so `db` doesn't resolve from it. The dev stack keeps a single network, because dev data is disposable. The runner reads its variables through a new `@nonete/env/mcp-runner` entry that declares only `MCP_RUNNER_TOKEN`, `NODE_ENV` and `LOG_LEVEL`.

### Three meta-tools in `/mcp`, not every server's tools merged into one list

`mcp_servers`, `mcp_tools` and `mcp_call` keep the tool list small and fixed, whatever is installed. They also work with a stateless server, which can't send `tools/list_changed`, and don't start every process just to list Colofón's tools. The alternative was to merge every server's tools into Colofón's list with a prefix (`tickets__list_tickets`). It gives native schemas and per-tool permissions in the client, but with ten servers there would be hundreds of tools in every agent's context, and every `tools/list` of Colofón would have to start them all. The cost of the chosen option: a client can only allow or ask for `mcp_call` as a whole.

### `v1.mcpServer` for the screen, an executor for the agent

The procedures, in a new `src/v1/mcp-server/` feature:

| Procedure | Builder | Method | What it does |
|---|---|---|---|
| `status` | `protectedProcedure` | `GET` | Whether the feature is on. |
| `config` | `adminSessionProcedure` | `GET` | The caller's JSON, under `mcpServers`. |
| `saveConfig` | `adminSessionProcedure` | `PUT` | Replaces the caller's set of servers in one transaction. |
| `list` | `adminSessionProcedure` | `GET` | The caller's servers, with their shares and their state from `POST /states`. A runner that doesn't answer gives `unknown`. |
| `share` | `adminSessionProcedure` | `PUT` | Replaces one server's organizations. |
| `restart` | `adminSessionProcedure` | `POST` | Asks the runner to stop the server. |
| `available` | `protectedProcedure` | `GET` | The servers the caller can use, with their addresses; it accepts API keys. |

`adminSessionProcedure` is a new builder in `index.ts`: `sessionProcedure` plus the role check of `requireAdmin`, with its own access meta value.

`mcp_servers` reads `v1.mcpServer.available` as the caller. `mcp_tools` and `mcp_call` go through `HostedMcpAccess`, an executor bound to the caller like `request`. It resolves the address with the same query as `available`, sends the configuration to the runner and maps the runner's errors to tool errors. It has no procedure, so the tool calls don't become a REST endpoint open to every API key. The access query follows `sharedSecretsOf`, plus the condition that the owner's `user.role` is `admin`. The new MCP code lives in `src/v1/mcp/tools/hosted.ts`, and the runner client in `src/v1/mcp-server/runner.ts` (`fetch` with the bearer token and timeouts a few seconds above the runner's).

### Storage

There are two tables in `packages/db/src/schema/mcp-server/`:

- `mcp_server`: `id` uuid, `user_id` (cascade), `name`, `command`, `args text[]`, `env jsonb`, timestamps, and a unique index on `(user_id, name)`.
- `mcp_server_share`: `(server_id, organization_id)` as the primary key, both cascading, plus an index on `organization_id`.

`env` is in plain text, as the user wants: it is never sent outside the owner's `config` and the runner. `saveConfig` validates with zod (`.strict()` entries, so an unknown key is refused by name), then deletes the missing names, updates the changed ones and inserts the new ones in one transaction. `assertSharedNameFree`'s rule doesn't apply to updates, because a name can't change in place: a renamed key is a delete plus an insert, and the new server has no shares.

### Frontend

The new feature is `apps/frontend/src/features/mcp-servers/manage/`, with the page `apps/frontend/src/pages/me/mcp.astro`, which redirects non-admins to `/me` on the server as the admin pages do. It gets an `adminOnly` surface under `me` in `app-surfaces.ts`. The editor is the existing `Textarea` in monospace, with a save button and the server's error message shown below it. There is no code-editor dependency. The servers are cards, like the secrets on `/me/secrets`, the sibling page they sit next to. State is refetched every 5 seconds while the page is visible (`refetchInterval`). Sharing reuses `sharing-field.tsx`.

## Risks / Trade-offs

- [A hosted process can read other processes' and the runner's `/proc/<pid>/environ`, so it can learn other servers' tokens and `MCP_RUNNER_TOKEN`] → Only admins install, and with the runner token a process could only do what the backend already lets admins do. The runner runs as a non-root user. Separate users per process are listed as later work.
- [A hosted process has outbound network access and the admin's token] → That's the point of the feature. Members act with the admin's token, so every `mcp_call` is logged with the caller, the API key, the server, its owner and the tool.
- [Prompt injection through a server's tool descriptions or results] → The MCP's instructions say hosted servers' answers are third-party data. Only admins choose which servers exist.
- [Many processes use memory] → The idle stop after 15 minutes. One process per server, not per member.
- [The first `uvx` or `npx` start is slow] → A 120 s start timeout and persistent caches, so only the first start downloads.
- [Tools that write local files now write to the server's working folder, not the user's checkout] → Expected. The folder persists, and the limitation goes in the runner's README.
- [`bun --hot` in dev reloads the pool's module] → The pool is on `globalThis`, so processes survive. A full restart of the runner stops them all, which is fine.

## Migration Plan

1. The user edits the schema with this change's tables, then generates and applies the migration.
2. Deploy: add `MCP_RUNNER_TOKEN` (at least 32 random characters) to the server's `.env` (`bootstrap.sh` only writes new files), and take the new `compose.prod.yml` with the `mcp-runner` service, the `mcp` network and the `mcp_data` volume.
3. Rollback: remove `MCP_RUNNER_TOKEN` or the service. The feature turns off and the rest keeps working. The tables can stay.
