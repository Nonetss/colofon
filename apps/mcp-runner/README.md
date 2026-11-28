# mcp-runner

The internal service that runs the hosted MCP servers: the local (stdio) servers that admins install in `/me/mcp`, in the same JSON format as VS Code or Cursor. The backend sends it each server's configuration with every request. The runner starts the server as a child process the first time it is needed, reuses it while it is in use, and relays the tool listings and calls to it. The behavior contract is the `mcp-runner` OpenSpec capability.

It has no database, no users and no public route. It only accepts the backend, which sends `Authorization: Bearer <MCP_RUNNER_TOKEN>`.

## API (port 3100)

| Route | Body | Answer |
| --- | --- | --- |
| `GET /health` | | `ok`, without a token |
| `POST /servers/:id/tools` | `{ config }` | `{ tools }`, as the server declares them |
| `POST /servers/:id/call` | `{ config, tool, arguments }` | `{ result }`, the server's result unchanged |
| `POST /servers/:id/stop` | | `{ stopped: true }` |
| `POST /states` | `{ ids }` | `{ states }`: status, start time, tool count, failure and the last 100 stderr lines |

`config` is `{ name, revision, command, args, env }`. A `revision` different from the running process's restarts it. Errors are `{ error: { code, message, stderr } }`, and never contain the values in `env`.

## Processes

- One process per server id, stopped after 15 minutes without requests.
- Timeouts: 120 s for the start (a first `uvx` or `npx` download), 120 s for a call (the process keeps running) and 30 s for a listing.
- Each process gets only its `env`, plus `PATH`, `HOME` and the cache locations. It never sees the runner's variables, its token included.
- Everything persistent lives in `.data/` (`/app/apps/mcp-runner/.data` in the image, the `mcp_data` volume in compose):
  - `servers/<id>/`: each server's current folder and `HOME`, kept across restarts;
  - `cache/` and `python/`: the `uv` and `npm` caches and the Python interpreters `uv` installs, shared by all servers, so a package is downloaded only once.
- Processes are not isolated from each other: they run as the same user and can see each other in `/proc`. That's why only admins install servers.
- A tool that writes local files writes them to its server's folder in `.data/servers/<id>/`, not to the user's checkout.

## Development

`bun run dev` (or the repo's `bun run dev:local`) starts it with `bun --hot` on `:3100`, reading `MCP_RUNNER_TOKEN` from the root `.env`. The pool lives on `globalThis`, so a reload doesn't stop the servers. `bun run test` drives the pool and the API with a stdio server written for the tests (`tests/fixtures/fake-server.ts`).
