# Docker and CI

Four compose files, one per way of running the stack: three at the root (dev, production-like, registry) and `apps/gateway/compose.yml`. The root ones run the four app images (frontend, backend, mcp-runner, gateway) plus stock `postgres:17`.

## Renaming on a new project

This repo is a template: the compose files still carry its own names. When a project starts from it, rename in `compose.yml`, `compose.dev.yml`, `compose.prod.yml` and `apps/gateway/compose.yml`:

- the compose project `name:` (`stack`, `stack-dev`), keeping `apps/gateway/compose.yml` on the same name as `compose.dev.yml` so both share the gateway's CA volume;
- the services' `container_name`s (`stack-*`, `stack-dev-*`), so two projects on one host don't collide;
- in `compose.yml` and `compose.prod.yml`, also the `POSTGRES_DB`; in `compose.prod.yml`, the `stack` network and the `stack-*` image names.

Renaming a service key also renames its hostname on the compose network: update the addresses that use it (`BACKEND_URL`, `DATABASE_URL`, the gateway's `routes.caddy` upstreams).

## `compose.dev.yml` (hot-reloading dev stack)

Project `stack-dev`, started by `bun run dev` (`up --build --watch`), removed by `bun run dev:down`. Runs frontend (`astro dev`, `:4320`) and backend (`bun --hot`, `:3000`) from `apps/*/Dockerfile.dev`, `gateway` from its production Dockerfile running `Caddyfile.dev` (the dev URL `https://localhost:4321`, local CA, HTTP/2, its CA in the `gateway_data` volume; plain `http://localhost:4321` is redirected to https on the same port by the `http_redirect` listener wrapper) and `db`. **Like production, only the gateway publishes a port** (`4321:4321`). Frontend (`astro dev --host 0.0.0.0`), backend and PostgreSQL stay on the stack's default network with `expose` only, and the gateway reaches them as `backend:3000` and `frontend:4320`. The apps read the root `.env`, and compose overrides only the container addresses: `BACKEND_URL=http://backend:3000` (frontend) and `DATABASE_URL` (the stack's `db`, backend). Never add `ports` or `network_mode: host` to another dev service; a new entry point goes through the gateway.

- `db` (`postgres:17`, container `stack-dev-db`, database `stack`, password `${POSTGRES_PASSWORD:-postgres}`, volume `db_data`, `pg_isready` healthcheck; shared definition `x-db`) is the dev database, on the private network only. The backend waits for it to be healthy and gets `DATABASE_URL=postgresql://postgres:…@db:5432/stack` whatever `.env` says; on boot it applies the committed migrations and seeds the admin. Native dev uses `db-native` (profile `native`, container `stack-dev-db-native`, published on `127.0.0.1:5432` (or `POSTGRES_PORT` when 5432 is taken), the `DATABASE_URL` in `.env.example`), started and stopped by `bun run postgres:start` / `postgres:stop`. Both share `db_data`, so run one or the other; `bun run dev:down -v` deletes the data.
- The content repositories' clones (one folder per repository id) live in the named volume `content_data` on the backend's `/app/.content`, so they survive recreating the container. The bare repositories of the hosted content repositories live apart, in the named volume `hosted_data` on `/app/.hosted`: clones are a disposable cache, while a hosted repository's only copy may be that volume, so back it up. No host content folder is mounted: the repositories come from the database. `compose.yml` and `compose.prod.yml` mount both the same way.
- No other bind mounts: `develop.watch` `sync`s app source (`apps/<app>/src`, the frontend's `public/`) and the `packages/*/src` the frontend imports (`api`, `auth`, `env`, `logger`), `sync+restart`s the `packages/*/src` the backend imports (`api`, `auth`, `content`, `cron`, `db`, `env`, `logger`: `bun --hot` was seen not to reload synced package edits, leaving a stale backend), `sync+restart`s `apps/frontend/astro.config.mjs` and the gateway's `Caddyfile.dev` and `routes.caddy`, and `rebuild`s on `bun.lock`, the root `package.json` and the app's own `package.json`. **A new TS package or source folder a service imports needs its own `sync` entry.**
- The frontend mounts the named volume `frontend_vite_cache` on `/app/apps/frontend/node_modules/.vite` (Vite's optimized-dependency cache), so recreating the container doesn't re-optimize dependencies and force a reload on the first page load. Vite invalidates it itself when the lockfile or config hash changes; `bun run dev:down -v` resets it by hand, and also the gateway's CA and the database's `db_data`. `astro.config.mjs` also pre-optimizes `@base-ui/react/**` (`optimizeDeps.include`) and warms up the island barrels, pages and middleware at dev startup (`vite.server.warmup`) — dev-only, `astro build` ignores both.

## `compose.yml` (production-like, builds from source)

Project `stack`, started by `bun run docker:up` (`up -d --build`); `docker:build`, `docker:down`, `docker:logs` are the other root scripts. The app is on `http://localhost:${FRONTEND_PORT:-4444}`.

| Service | Ports | Notes |
| --- | --- | --- |
| `frontend` | `expose` 4321 | Astro SSR only, reached through the gateway. Waits for a healthy backend. Healthcheck `bun -e fetch('http://localhost:4321/login')`. |
| `backend` | `expose` 3000 | Waits for a healthy `db`. Healthcheck `bun -e fetch('http://localhost:3000/')`. |
| `gateway` | `${FRONTEND_PORT:-4444}` → 80 | Caddy (`apps/gateway/`): `/rpc/*`, `/api/*`, `/git/*`, `/mcp`, `/scalar*`, `/openapi.json` → backend, the rest → frontend. Waits for a healthy frontend. Healthcheck `wget http://localhost/health`. |
| `db` | none | `postgres:17`, password `${POSTGRES_PASSWORD:-postgres}`, database `stack`, volume `db_data`. |

Every app reads the root `.env` (`required: false`); container addresses are overridden in `environment` (`references/env.md`).

## `compose.prod.yml` (registry images)

Prebuilt images `ghcr.io/nonetss/colofon-{frontend,backend,gateway}:main`, the same four services on a `colofon` bridge network, all reading one `.env` generated by `scripts/bootstrap.sh` in the deployment directory (`env_file: .env`, required). **Only `gateway` declares `ports`** (`${FRONTEND_PORT:-4444}:80`); every other service uses `expose` or nothing. Keep it that way: a new public route goes in the gateway's site, never as a `ports` entry on another service. The backend migrates the database and seeds the admin on startup, so a deployment needs no manual database step.

## `apps/gateway/compose.yml`

Runs only the gateway on the host network for native dev (`bun run gateway`), with the same `Caddyfile.dev`, upstreams (`localhost:3000`, `localhost:4320`) and `gateway_data` volume as `compose.dev.yml`. Same project name (`stack-dev`), so both share the volume `stack-dev_gateway_data` and therefore the CA. Required for native dev: `https://localhost:4321` is only served here.

## The MCP runner in compose

Every root compose file runs `mcp-runner` (`apps/mcp-runner`, `expose` 3100, healthcheck `bun -e fetch('http://localhost:3100/health')`, the `mcp_data` volume on `/app/apps/mcp-runner/.data`). **It never gets `env_file: .env`**: its `environment` passes only `MCP_RUNNER_TOKEN` (interpolated from the root `.env`), `LOG_LEVEL` and, outside dev, `NODE_ENV`, so the processes it runs can't read the database URL or the secrets key. The backend gets `MCP_RUNNER_URL=http://mcp-runner:3100` and doesn't wait for it. In `compose.yml` and `compose.prod.yml` the runner is only on the `mcp` network, shared with the backend alone, so `db` doesn't resolve from it; the dev stack keeps one network. With `MCP_RUNNER_TOKEN` unset the runner exits and the hosted servers stay off; the rest of the stack works.

## Dockerfiles

- `apps/backend/Dockerfile`, `apps/frontend/Dockerfile` — build and run on `oven/bun:${BUN_VERSION}-slim` (no Node; `BUN_VERSION` is an `ARG` kept in sync with the root `packageManager`; compose healthchecks use `bun -e`). Copy every workspace manifest first, `bun install --frozen-lockfile` (cache mount `/root/.bun/install/cache`), then `COPY . .` + build with `SKIP_ENV_VALIDATION=1` — dependency changes are the only thing that busts the install layer. Runtime images ship no `node_modules`: the backend copies `dist` plus `packages/db/src/migrations`, `packages/api/skills` and `doc-example/.agents/skills` (the platform's Agent Skills), all resolved as `../../…` from `WORKDIR apps/backend`; the frontend copies `dist` and runs `dist/server/entry.mjs` on `HOST=0.0.0.0`, `PORT=4321`. The backend runtime stage and `apps/backend/Dockerfile.dev` also install `git` and `ca-certificates` (apt, Debian base) for the content sync of the content repositories.
  - **When adding a Bun workspace, add its `package.json` COPY line to both.**
- `apps/gateway/Dockerfile` — `caddy:2-alpine` plus `Caddyfile`, `Caddyfile.dev` and `routes.caddy` in `/etc/caddy`; `CMD` runs `Caddyfile` (the dev compose files override it with `Caddyfile.dev`); no build step. The frontend image has no proxy of its own. `routes.caddy` also sets the baseline security headers (`nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, no `Server`); HSTS and CSP are deliberately left out (see its comment). A feature that needs camera, microphone, geolocation, payment or USB relaxes `Permissions-Policy` there.
- `apps/mcp-runner/Dockerfile` — the backend's build stage; the runtime adds `git`, `ca-certificates`, `uv`/`uvx` (copied from `ghcr.io/astral-sh/uv`) and `node`/`npm`/`npx` (copied from `node:22-trixie-slim`), and runs as the non-root `runner` user from `WORKDIR apps/mcp-runner`. Its `Dockerfile.dev` has the same tools.
- `apps/{backend,frontend,mcp-runner}/Dockerfile.dev` — dev images for `compose.dev.yml`: same dependency layer as prod, `CMD` is the app's dev server (`bun run --hot src/index.ts`, `bun run dev --host 0.0.0.0`, which is `astro dev --port 4320` on all interfaces so the gateway reaches it over the compose network). Production Dockerfiles and CI never use them. **When adding a Bun workspace, add its `package.json` COPY line to every Dockerfile and `Dockerfile.dev`.**
- `.dockerignore` keeps `node_modules`, build outputs, Dockerfiles, `compose.yml`, every `.env*` (except `.env.example`) and all of `doc-example/` but its `.agents/skills/` out of the build context.

## CI

`.github/workflows/docker-build.yml` — on pushes to `main`, detects which images changed (backend: `apps/backend/`, `packages/`, `doc-example/.agents/skills/`, root manifests; frontend: `apps/frontend/`, `packages/`, root manifests; mcp-runner: `apps/mcp-runner/`, `packages/`, root manifests; gateway: `apps/gateway/`; the workflow itself and `.dockerignore` rebuild all; a manual run from the Actions tab, `workflow_dispatch`, rebuilds all too) and builds and pushes those of the four (`…-backend`, `…-frontend`, `…-mcp-runner`, `…-gateway`) to `ghcr.io/<owner>/<repo>-<app>` for `linux/amd64` and `linux/arm64` (login with the workflow's `GITHUB_TOKEN`, `packages: write`; no secret to configure). Each architecture builds natively on its own GitHub-hosted runner (`ubuntu-26.04`, `ubuntu-26.04-arm`; no QEMU) with a registry layer cache per branch and architecture, and pushes `<branch>-<sha8>-<arch>`; a `merge` job joins both with `docker buildx imagetools create` under the tags `latest`, branch name and `<branch>-<sha8>`. It runs no lint, type-check or test step.

`.gitea/workflows/docker-build.yml` — the same pipeline for the Gitea remote (Gitea runs `.gitea/workflows` and ignores `.github/workflows` when the former exists; GitHub ignores `.gitea/`, so both coexist). Same change rules (with its own file as the rebuild-all trigger) and tags, but a fixed three-entry matrix where each job runs its own change detection and skips build/push when nothing affects it (Gitea can't reliably build a matrix from a previous job's outputs), `max-parallel: 2`, `ubuntu-latest` runner label, plain `docker build` on the runner's own daemon (local layer and `--mount=type=cache` reuse, no registry cache) and push to the Gitea container registry `<gitea-host>/<owner>/<repo>-<app>` (host taken from `github.server_url`), logging in with `github.actor` and the `TOKEN` repo secret (a token with `write:package`). No deploy step. When a change rule changes, update both workflows.
