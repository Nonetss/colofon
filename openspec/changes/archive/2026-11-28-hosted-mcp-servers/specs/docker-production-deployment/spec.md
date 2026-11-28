## MODIFIED Requirements

### Requirement: Production compose from registry images

`compose.prod.yml`, with compose project name `colofon`, SHALL run `frontend`, `backend`, `mcp-runner` and `gateway` from the registry images `ghcr.io/nonetss/colofon-frontend:main`, `ghcr.io/nonetss/colofon-backend:main`, `ghcr.io/nonetss/colofon-mcp-runner:main` and `ghcr.io/nonetss/colofon-gateway:main`. Alongside them it SHALL run a `db` service (`postgres:17`, database `doc`, password `POSTGRES_PASSWORD` from `.env`, data in the named volume `db_data`).

Containers SHALL be named `colofon-<service>`. Every service but `mcp-runner` SHALL share a bridge network `colofon`; `mcp-runner` SHALL be only on a second bridge network `mcp`, shared with the backend alone, so the processes it runs can't reach the database, the frontend or the gateway. The app services except `mcp-runner` SHALL load `.env` through `env_file`. The backend SHALL receive `NODE_ENV=production`, `BETTER_AUTH_URL` set to the `.env`'s `CORS_ORIGIN` and `MCP_RUNNER_URL=http://mcp-runner:3100`. The frontend SHALL receive `BACKEND_URL=http://backend:3000`. `mcp-runner` SHALL receive only `MCP_RUNNER_TOKEN` from `.env`, plus `NODE_ENV=production` and `LOG_LEVEL`. The gateway SHALL publish `${FRONTEND_PORT:-4444}:80`.

#### Scenario: Starting a deployment

- **WHEN** an operator runs `docker compose -f compose.prod.yml --env-file .env up -d` in a directory holding a `.env` written by `scripts/bootstrap.sh`
- **THEN** compose SHALL pull the `stack-*` images, start `db`, `backend`, `mcp-runner`, `frontend` and `gateway`, and serve the app on `FRONTEND_PORT`

#### Scenario: Data survives a redeploy

- **WHEN** the stack is recreated with newer images
- **THEN** the database data SHALL be kept in the `db_data` volume

#### Scenario: Standalone deployment directory

- **WHEN** `compose.prod.yml` is started from a directory that contains only it and `.env`
- **THEN** every service SHALL start with its full configuration, without reading any other file

### Requirement: Healthchecks, startup order and restart policy

Every service in `compose.prod.yml` SHALL declare a healthcheck and `restart: unless-stopped`; the Bun apps SHALL run with `init: true`. The backend healthcheck SHALL request `http://localhost:3000/`, the frontend healthcheck `http://localhost:4321/login`, the MCP runner healthcheck `http://localhost:3100/health`, the `db` healthcheck SHALL run `pg_isready -U postgres -d stack`, and the gateway healthcheck SHALL probe Caddy inside its own container. The backend SHALL start only after `db` is healthy and the frontend only after the backend is healthy. The backend SHALL NOT wait for the MCP runner: with the runner down, everything but the hosted MCP servers SHALL keep working.

#### Scenario: Database not ready yet

- **WHEN** the stack starts and Postgres is still initializing
- **THEN** the backend SHALL NOT start until the `db` healthcheck passes

#### Scenario: Crashed container

- **WHEN** the backend process exits unexpectedly
- **THEN** compose SHALL restart it

#### Scenario: Runner down

- **WHEN** the MCP runner container is stopped
- **THEN** the backend SHALL keep serving the reader, the API and the documentation MCP's other tools

### Requirement: Local production-like compose

`compose.yml`, with compose project name `stack`, SHALL build the production images locally from the same `Dockerfile`s. It SHALL run `frontend`, `backend`, `mcp-runner`, `gateway` and `db` with the same healthchecks, using the root `.env` (optional) through `env_file` for every app but `mcp-runner`, which SHALL receive only `MCP_RUNNER_TOKEN`, `NODE_ENV` and `LOG_LEVEL`. Its `db` service (`postgres:17`, database `stack`, data in the named volume `db_data`) SHALL publish no port, and the backend SHALL start only after it is healthy. The gateway SHALL publish `${FRONTEND_PORT:-4444}:80`. The backend SHALL receive `NODE_ENV=production`, a `DATABASE_URL` pointing at `db:5432/stack`, `BETTER_AUTH_URL` and `CORS_ORIGIN` both set to `http://localhost:${FRONTEND_PORT:-4444}`, and `MCP_RUNNER_URL=http://mcp-runner:3100`. The root scripts `docker:build`, `docker:up`, `docker:down` and `docker:logs` SHALL operate on it.

#### Scenario: Running production images locally

- **WHEN** a developer runs `bun run docker:up` without `FRONTEND_PORT` set
- **THEN** the production images SHALL be built from source, the database SHALL start in the `db` container, the MCP runner SHALL start in the `mcp-runner` container, and the app SHALL be served through the gateway at `http://localhost:4444`

### Requirement: CI builds only the changed images

`.github/workflows/docker-build.yml` SHALL, on push to the configured branches (including `main`), determine which of the `backend`, `frontend`, `mcp-runner` and `gateway` images are affected by the pushed changes and build and push only those, as a matrix. A manual run (`workflow_dispatch`) SHALL build and push all four. The backend, frontend and MCP runner SHALL be affected by changes under their app directory, `packages/`, `package.json`, `bun.lock` or `bunfig.toml`; the gateway by changes under `apps/gateway/`; and every image by changes to the workflow itself or `.dockerignore`. A new branch, a force push or a missing base commit SHALL build every image. Each image SHALL be built for `linux/amd64` and `linux/arm64`, each architecture natively on its own GitHub-hosted runner (`ubuntu-26.04` and `ubuntu-26.04-arm`, without emulation), and pushed under an architecture tag `<branch>-<short sha>-<arch>`; a merge job SHALL then join both into one multi-arch manifest. Images SHALL be pushed to the GitHub Container Registry, authenticated with the workflow's `GITHUB_TOKEN` (`packages: write`), as `ghcr.io/<owner>/<repo>-<app>` in lowercase (for this repo `ghcr.io/nonetss/colofon-<app>`), the manifest with the tags `latest`, the branch name and `<branch>-<short sha>`, using a registry layer cache per branch and architecture that falls back to `main`'s. A newer push to the same branch SHALL cancel a running build.

#### Scenario: Frontend-only change

- **WHEN** a push to `main` changes only files under `apps/frontend/`
- **THEN** CI SHALL build and push only the `colofon-frontend` image, for amd64 and arm64, under a manifest tagged `latest`, `main` and `main-<short sha>`

#### Scenario: Runner-only change

- **WHEN** a push to `main` changes only files under `apps/mcp-runner/`
- **THEN** CI SHALL build and push only the `colofon-mcp-runner` image

#### Scenario: Pulling on an arm64 server

- **WHEN** an arm64 host pulls `ghcr.io/nonetss/colofon-backend:main`
- **THEN** the manifest SHALL resolve to the image built for `linux/arm64`

#### Scenario: Shared package change

- **WHEN** a push changes a file under `packages/`
- **THEN** CI SHALL rebuild the backend, frontend and MCP runner images and SHALL NOT rebuild the gateway image

#### Scenario: Nothing to build

- **WHEN** a push changes only files that affect no image
- **THEN** the build job SHALL be skipped

## ADDED Requirements

### Requirement: MCP runner image

The MCP runner SHALL have a production `apps/mcp-runner/Dockerfile` with the same build stage as the backend's (manifest-first cached install, bundled with no `node_modules` at runtime) and a runtime stage based on `oven/bun:${BUN_VERSION}-slim` that adds `uv`/`uvx` (from Astral's official image), `node`/`npm`/`npx`, `git` and CA certificates. It SHALL expose only port `3100` to the Docker network and run as a non-root user. Its data folder (the servers' working folders, the `uv` and `npm` caches and the Python interpreters `uv` installs) SHALL be a single directory.

#### Scenario: Tools available

- **WHEN** the runner image runs `uvx --version`, `npx --version` and `git --version`
- **THEN** each SHALL succeed

### Requirement: Runner network and data

In `compose.yml` and `compose.prod.yml` the MCP runner SHALL share a network only with the backend. Both files SHALL mount a named volume `mcp_data` on the MCP runner's data folder, so the hosted servers' files and the downloaded packages are kept when the stack is recreated with newer images.

#### Scenario: Database out of reach

- **WHEN** a hosted server tries to connect to `db:5432`
- **THEN** the name SHALL NOT resolve from the runner's container

#### Scenario: Redeploy

- **WHEN** the stack is recreated with a newer runner image
- **THEN** a hosted server that wrote files in its working folder SHALL find them, and its packages SHALL NOT be downloaded again
