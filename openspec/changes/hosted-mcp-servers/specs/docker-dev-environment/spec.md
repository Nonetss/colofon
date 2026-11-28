## MODIFIED Requirements

### Requirement: Hot-reloading Docker dev stack

The repo SHALL provide `compose.dev.yml`, with compose project name `stack-dev`, running `frontend`, `backend`, `mcp-runner`, `gateway` and `db` on the stack's private network. Like production, the `gateway` SHALL be the only service that publishes a port (`4321:4321`, see "HTTPS and HTTP/2 dev entry on the usual port"). `frontend`, `backend`, `mcp-runner` and `db` SHALL use `expose` only, and no dev service SHALL use `network_mode: host`. Each app SHALL run its development server from source: the frontend `astro dev` on `0.0.0.0:4320`, the backend `bun --hot` on `:3000` and the MCP runner `bun --hot` on `:3100`. The gateway SHALL reach them as `frontend:4320` and `backend:3000`, and SHALL NOT route to the runner. The backend SHALL reach the database at `db:5432` and the runner at `mcp-runner:3100`. `bun run dev` SHALL run `docker compose -f compose.dev.yml up --build --watch` and `bun run dev:down` SHALL remove the containers.

#### Scenario: Starting the dev stack

- **WHEN** a developer runs `bun run dev`
- **THEN** compose SHALL build the dev images, start all five services with file watching enabled for the apps, and the app SHALL be reachable at `https://localhost:4321`

#### Scenario: Single published port

- **WHEN** the dev stack runs
- **THEN** only the host port `4321` SHALL be bound by the stack, and the backend (`3000`), the frontend dev server (`4320`), the MCP runner (`3100`) and PostgreSQL (`5432`) SHALL NOT be reachable from the host except through the gateway's routing

#### Scenario: Production-like routing in the dev stack

- **WHEN** the dev stack runs and the browser requests `https://localhost:4321/rpc/...`, `/api/...`, `/scalar` or `/openapi.json`
- **THEN** the gateway SHALL forward them to `backend:3000` and every other path to `frontend:4320`

### Requirement: Dev images separate from production images

Each of backend, frontend and MCP runner SHALL have an `apps/<app>/Dockerfile.dev` that installs dependencies with the same manifest-first cached layer as its production `Dockerfile`, copies the source and starts the app's dev server (`bun run --hot src/index.ts` for the backend and the runner, `bun run dev --host 0.0.0.0` for the frontend, whose `dev` script runs `astro dev --port 4320`). The runner's dev image SHALL provide the same `uv`/`uvx`, `node`/`npx`/`npm` and `git` as its production image. Only `compose.dev.yml` SHALL use the `Dockerfile.dev` files; the production `Dockerfile`s, `compose.yml`, `compose.prod.yml` and the CI workflow SHALL NOT.

#### Scenario: Production build unaffected

- **WHEN** CI builds the production images
- **THEN** it SHALL use the production `Dockerfile`s and never a `Dockerfile.dev`

## ADDED Requirements

### Requirement: Runner edits and data in the dev stack

`compose.dev.yml` SHALL sync edits under `apps/mcp-runner/src` and the `packages/*/src` the runner uses into its container, where `bun --hot` reloads them without restarting the hosted servers' processes, and SHALL rebuild the runner's image when its `package.json` or the lockfile changes. It SHALL mount a named volume on the runner's data folder (the servers' working folders and the `uv` and `npm` caches), so downloaded packages survive container recreation.

#### Scenario: Editing the runner

- **WHEN** a developer edits a file under `apps/mcp-runner/src` with the dev stack running
- **THEN** the change SHALL reach the runner's container and be reloaded without rebuilding its image

#### Scenario: Caches kept

- **WHEN** the dev stack is recreated with `bun run dev:down` and `bun run dev`
- **THEN** a hosted server started before SHALL start again without downloading its packages
