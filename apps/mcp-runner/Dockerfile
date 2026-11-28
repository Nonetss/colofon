# Keep in sync with "packageManager" in the root package.json.
ARG BUN_VERSION=1.4.2

# ── Build stage ──────────────────────────────────────────────────────────────
FROM oven/bun:${BUN_VERSION}-slim AS build
WORKDIR /app
ENV SKIP_ENV_VALIDATION=1

# Manifests first, as in apps/backend/Dockerfile: every workspace
# package.json must be present or --frozen-lockfile rejects the install.
COPY package.json bun.lock bunfig.toml ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY apps/mcp-runner/package.json apps/mcp-runner/
COPY apps/site/package.json apps/site/
COPY packages/api/package.json packages/api/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/content/package.json packages/content/
COPY packages/cron/package.json packages/cron/
COPY packages/db/package.json packages/db/
COPY packages/env/package.json packages/env/
COPY packages/logger/package.json packages/logger/
RUN --mount=type=cache,target=/root/.bun/install/cache bun install --frozen-lockfile

COPY . .

ENV NODE_ENV=production
# tsdown bundles every dependency into dist/, so the runtime needs no
# node_modules.
RUN cd apps/mcp-runner && bun run build

# ── Runtime stage ─────────────────────────────────────────────────────────────
# Bun runs the runner; the hosted servers need uvx (Python packages, with the
# interpreters uv downloads) and npx (npm packages), plus git for the ones
# installed from a repository.
FROM oven/bun:${BUN_VERSION}-slim AS runtime
ENV NODE_ENV=production

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates \
  && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.9.5 /uv /uvx /usr/local/bin/
COPY --from=node:22-trixie-slim /usr/local/bin/node /usr/local/bin/node
COPY --from=node:22-trixie-slim /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
  && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx

COPY --from=build /app/apps/mcp-runner/dist /app/apps/mcp-runner/dist

# The servers run as this unprivileged user, like the runner. Everything they
# keep (their folders, the uv and npm caches, uv's Python interpreters) lives
# in .data, the mcp_data volume in compose.
RUN useradd --create-home --uid 10001 runner \
  && mkdir -p /app/apps/mcp-runner/.data \
  && chown runner:runner /app/apps/mcp-runner/.data
USER runner

EXPOSE 3100

WORKDIR /app/apps/mcp-runner
CMD ["bun", "dist/index.mjs"]
