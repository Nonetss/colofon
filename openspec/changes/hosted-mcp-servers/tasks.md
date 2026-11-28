## 1. Database (the user generates and applies the migration)

- [x] 1.1 Add `packages/db/src/schema/mcp-server/` with `mcp_server` and `mcp_server_share` as design.md describes, export them from `schema/index.ts` with their relations, and verify `bun run check-types` passes. This edit is part of this approved change. Don't generate, push or apply migrations: tell the user the schema is ready.
- [x] 1.2 Add the new tables to the fake database of `@nonete/db/testing` if it needs declaring them, and verify that an existing `packages/api` test still passes.

## 2. Environment

- [x] 2.1 Add the optional `MCP_RUNNER_URL` (URL) and `MCP_RUNNER_TOKEN` (32 or more characters) to `packages/env/src/server.ts`, plus a `hostedMcpEnabled()` helper (both set), and verify the env tests cover the short token and a URL without a token.
- [x] 2.2 Add the `@nonete/env/mcp-runner` entry (`MCP_RUNNER_TOKEN` required, `NODE_ENV`, `LOG_LEVEL`) with its `exports` entry in `packages/env/package.json`, and verify that the runner fails to start without a token and starts without `DATABASE_URL`.
- [x] 2.3 Document both variables in `.env.example` (`MCP_RUNNER_URL=http://localhost:3100` for native dev, and a token placeholder), generate `MCP_RUNNER_TOKEN` in `scripts/setup-dev.sh` and `scripts/bootstrap.sh`, and verify each with `bash -n` and a run of `setup-dev.sh --force` in a scratch copy.

## 3. MCP runner (`apps/mcp-runner`)

- [x] 3.1 Scaffold the workspace (`package.json` with `dev`, `build`, `check-types` and `test`, `tsconfig.json`, `tsdown.config.ts`, `src/index.ts` on Hono at `:3100`, `.data/` in `.gitignore`), add it to turbo and to the root `test` script, and verify `bun install` and `bun run check-types` pass.
- [x] 3.2 Implement the bearer-token middleware and `GET /health`, and verify with tests that a wrong or missing token gives 401 and that `/health` answers `ok` with no token.
- [x] 3.3 Implement the process pool on `globalThis`: start on demand with `StdioClientTransport`, a single start shared by concurrent requests, a restart when the revision changes, the environment built from scratch, a working folder per server, the stderr ring buffer of 100 lines, the `failed` state with the exit code, the 15-minute idle stop and the stop on shutdown. Verify with tests against a tiny fake stdio MCP server written for the suite: one process for two concurrent calls, a restart on a new revision, no inherited `MCP_RUNNER_TOKEN` in the child, the stderr kept after a crash, and the next call starting again.
- [x] 3.4 Implement `POST /servers/:id/tools`, `/call` and `/stop` and `POST /states`, with the 120 s start and call timeouts and the 30 s listing timeout and results relayed unchanged, and verify with tests that cover an image block passed through, an unknown tool, a call timeout that keeps the process, and an error text without `env` values.
- [x] 3.5 Write `apps/mcp-runner/README.md` (what it is, its API, the folders, the limitation of file-based tools) and verify every path it cites exists.

## 4. API (`packages/api`)

- [x] 4.1 Add `adminSessionProcedure` to `src/index.ts`, and verify with tests that an API key gives `FORBIDDEN`, a session without the admin role gives `FORBIDDEN` and an admin session passes.
- [x] 4.2 Add `src/v1/mcp-server/runner.ts` (the runner client: bearer token, timeouts, the revision hash, unreachable mapped to `unknown`), and verify with tests that use a fake `fetch`.
- [x] 4.3 Add the `v1.mcpServer` feature (`input`, `output`, `handler`, `router`) with `status`, `config`, `saveConfig`, `list`, `share`, `restart` and `available` as design.md describes. Reuse `src/shared/organization-shares.ts` and the shape of `sharedSecretsOf` for access, and register it in `src/v1/router.ts`. Verify with handler tests: every refusal with its code and no write (invalid JSON, both top-level keys, `type: http`, an unknown key, a bad name, a non-admin, the feature off), the replace-all save, `servers` read back as `mcpServers`, a name conflict in an organization, a share skipped for an organization the owner isn't in, and `available` dropping servers whose owner left the organization or lost the admin role.
- [x] 4.4 Add `src/v1/mcp/tools/hosted.ts` (`mcpServersTool`, `mcpToolsTool`, `mcpCallTool`, their schemas and `HostedMcpAccess`, bound to the caller), with the call logged without arguments or results, and verify with tests in `tests/v1/mcp/tools/hosted.test.ts`: the texts, the structured content, the unknown-address error, the upstream error flag kept, and the timeout error.
- [x] 4.5 Register the three tools in `src/v1/mcp/server.ts` only when `hostedMcpEnabled()`, with the annotations from the spec and the extra instructions line, add `MCP_HOSTED_TOOL_NAMES` to `setup.ts`, pass the access from `apps/backend/src/routers/mcp.ts`, and verify that `http.test.ts` lists 12 tools with the feature off and 15 with it on.
- [x] 4.6 Describe the three tools in the `colofon` skill (`packages/api/skills/`) and in `/llms.txt`'s guide as conditional tools, and verify the skill's tests still pass.

## 5. Frontend

- [x] 5.1 Add the `adminOnly` surface `me-mcp` ("Servidores MCP", `/me/mcp`) under `me` in `app-surfaces.ts` with an icon, and verify that the profile navigation and the surface search hide it for non-admins (the existing tests of `site-nav`/search).
- [x] 5.2 Add `apps/frontend/src/pages/me/mcp.astro`, which redirects non-admins to `/me` on the server, and the `features/mcp-servers/manage` slice: the JSON editor (`Textarea`, monospace, save, the refusal message), the "runner not configured" state, the server cards, as on `/me/secrets` (state, tools, expandable stderr, `sharing-field.tsx`, restart with a `Hint`) and a 5 s `refetchInterval`, with invalidation by `.key()` after save, share and restart. Verify with `check-types`, Biome and `bun run tailwind:check`.

## 6. Docker and CI

- [x] 6.1 Write `apps/mcp-runner/Dockerfile` (the backend's build stage, a runtime on `oven/bun:slim` with `uv` from `ghcr.io/astral-sh/uv`, `nodejs`/`npm`, `git`, CA certificates, a non-root user, the data folder) and `Dockerfile.dev`, and verify that `docker build` succeeds and that `uvx --version`, `npx --version` and `git --version` run in the image. Building an image doesn't touch the user's running stack.
- [x] 6.2 Add `mcp-runner` to `compose.yml`, `compose.prod.yml` and `compose.dev.yml`: no `env_file`, only `MCP_RUNNER_TOKEN`, `NODE_ENV` and `LOG_LEVEL`; `MCP_RUNNER_URL=http://mcp-runner:3100` on the backend; the `mcp` network in `compose.yml` and `compose.prod.yml`; the `mcp_data` volume; a healthcheck on `/health`; `restart` and `init`; dev watch rules. Verify with `docker compose -f <file> config` for each file.
- [x] 6.3 Add `mcp-runner` to the `.github/workflows/docker-build.yml` matrix and its change detection (`apps/mcp-runner/`, `packages/`, the manifests), and verify the workflow parses and that the change-detection logic includes the runner for a runner-only change.

## 7. Conventions and validation

- [x] 7.1 Update the `stack` skill: add `apps/mcp-runner` to `references/workspaces.md`, the service and image to `references/docker.md`, the variables to `references/env.md`, the three tools and `HostedMcpAccess` to `references/api/mcp.md`, the runner suite to `references/testing.md`, and the project map in `AGENTS.md`. Verify every cited path exists.
- [x] 7.2 Run `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test`, and verify that all pass.
