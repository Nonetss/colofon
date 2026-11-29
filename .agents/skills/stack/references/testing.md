# Testing and validation

Which tests a change needs and how to write them: `references/writing-unit-tests.md`. This file covers how the suites are set up and run.

## What an agent runs

1. `bun run --filter <workspace> check-types` for the workspaces touched (or `bun run check-types`).
2. `bunx biome check <paths>` (or `bun run check`).
3. `bun run test` when a workspace with a suite changed, or anything it imports. `turbo run test --filter=<workspace>` runs one suite (`@nonete/api`, `@nonete/content`, `@nonete/cron`, `frontend`).

Live checks of `/scalar`, `/openapi.json`, `/rpc` or the UI happen only when the user explicitly asks. If runtime confirmation is needed, ask the user for a screenshot or a pasted response.

## Unit suites — `bun run test`

`turbo test --log-order=grouped --ui=stream` runs every workspace `test` script and exits non-zero on any failure. Five workspaces have one, each run with `bun test --only-failures`: `packages/api`, `packages/content`, `packages/cron`, `apps/frontend` and `apps/mcp-runner` (which spawns its own stdio test server, `tests/fixtures/fake-server.ts`, but reaches no network or service).

The run is kept quiet so a green run is a few lines per suite: Turbo prints each suite's output as one block instead of interleaving them, and `bun test` hides passing tests (failures still print with their diff, then the pass/fail counts). Running `bun test` directly inside a workspace lists every test.

Every suite follows the same rules:

- **Hermetic.** No database connection, network call or running service (backend, gateway, Postgres, a content remote). A suite passes with nothing running and no `.env`, and gives the same results with a root `.env` present. Code that queries the database runs against the fake database (below), `fetch` is replaced with `spyOn(globalThis, "fetch")` (restored in `afterAll`), and anything that depends on the clock or timezone runs under `TZ=UTC` with `setSystemTime` or `jest.useFakeTimers()` from `bun:test`.
- **Tests live in `tests/` at the workspace root**, outside the runtime source (`src/`). Each workspace's `bunfig.toml` limits discovery to its tests (`apps/frontend`: `tests/unit/`). Tests are type-checked and linted with the rest of the workspace.
- **No relative imports.** Packages reach their test files through a `"#tests/*": "./tests/*.ts"` entry in `package.json` `imports`, placed before `"#*"` (`#tests/fixtures/context`). The frontend uses `@/` for `src/`.
- **Module mocks last for the whole run.** `mock.module(...)` in `bun test` replaces a module for every later file in the process. A specifier is mocked in one place (a preload, or a single file for a module only that file uses), and the fake behind it is shared and reset per test. Prefer a production injection point (`bindCronService`) or `spyOn` on a real object over `mock.module`.

### The fake database — `@nonete/db/testing`

`packages/db/testing/` (exported as `@nonete/db/testing`, outside `src/`) holds:

- `createFakeDb()`: a stand-in for the Drizzle `db` that accepts any call chain the code builds (`$dynamic()`, joins, conflict clauses and `orderBy`/`limit` are just steps). Awaiting a chain records `{ op, steps }` and resolves the next result queued for its operation: `query.<table>.findFirst`, `query.<table>.findMany`, `select`, `insert`, `update`, `delete`. `transaction(fn)` records a `transaction` entry and runs `fn` with the fake itself, so writes on `tx` are queued and recorded like writes on `db`. The API is `queue(op, ...results)`, `queueError(op, error)`, `calls(op?)`, `reset()` and `db`, typed as the real `Db`. `stepArgs(call, "set")` reads a step's arguments. Awaiting a chain with nothing queued rejects with the operation's name.
- Row factories with fixed defaults for the tables the suites use (`cronJobRow`, `userRow`, `commentRow`, `organizationRow`… plus `NOW`; the list is `testing/rows.ts`). Relational results are built by spreading a row and adding the relation (`{ ...commentRow(), author: userRow() }`).

It checks what the code reads and writes, not the SQL. Queue results in the order the code awaits them, and assert writes through `calls(...)`.

### `packages/api` — `bun test`

- `tests/setup.ts` (preload) *overwrites* the server env with placeholders. `DATABASE_URL` points at a closed loopback port. The optional integration vars (`ADMIN_*`, `OIDC_*`, `CONTENT_*`, `SKIP_ENV_VALIDATION`) are set to `""`, not deleted: `@nonete/env/server` loads the root `.env` with dotenv, which refills unset vars but never overrides set ones, and `emptyStringAsUndefined` reads `""` as unset. When `packages/env/src/server.ts` gains a required var, add a placeholder there. Turbo passes the shell's env through to the task (`passThroughEnv` in `turbo.json`), which is why the preload overwrites instead of defaulting.
- The same preload mocks two process-wide boundaries once, each backed by a fixture in `tests/fixtures/`:
  - `@nonete/db` → `fakeDb` (`db.ts`). Call `fakeDb.reset()` in `beforeEach`.
  - `@nonete/env/server` → `testEnv` (`env.ts`), a mutable copy of the validated env. Integrations start off, so a root `.env` never re-enables one; a test turns one on (`testEnv.OIDC_CLIENT_ID = …`). Call `resetEnv()` in `beforeEach`.
  The env fixture is imported dynamically in the preload, after the placeholders are set.
- Layout mirrors `src/`:
  - `tests/index.test.ts` covers the procedure builders.
  - `tests/shared/<helper>.test.ts` covers the helpers.
  - `tests/v1/<feature>/<topic>.test.ts` covers feature handlers.
  - Test files never go under `src/`.
- Other fixtures in `tests/fixtures/`:
  - `context.ts`: contexts.
  - `cron-service.ts`: a `CronService` of `mock()` methods bound through `bindCronService`. Call `resetCronService()` in `beforeEach`.
  - `auth.ts`: Better Auth API key shapes. Spy on `auth.api.<method>` with `spyOn`.
  - `errors.ts`: `expectErrorCode(promise, code)`.
- Call procedures with `call(procedure, input, { context })` from `@orpc/server`, which runs the middleware chain as the router does, or call the handler directly when the rule under test lives there. Assert a failure by its `ORPCError` `code`.
- Registries are tested in place. Entity-icon handler tests register a fake target in `beforeEach` and delete it in `afterEach`.
- Mock any other module only when there is no injection point: `tests/index.test.ts` replaces `#lib/auth/permissions` before dynamically importing `#index`.

### `packages/cron` — `bun test`

- No preload: the package imports only the schema and the logger type. The fake database is injected through the existing options (`createCronService({ db })`, `createScheduler({ db, … })`, `syncDeclaredJobs({ db, … })`). `tests/fake-db.test.ts` is the fake's own self-test.
- `tests/fixtures/logger.ts`: `pino({ level: "silent" })`.
- `tests/fixtures/bun-cron.ts`: `installFakeBunCron()` replaces in-process `Bun.cron` with a recorder that keeps the real `parse`. A test fires a job with `jobs[i].fire()`, and no timer runs. Call `restore()` in `afterEach`.
- `runNow` returns before the run finishes. Wait for the final status through `onRunChange`, never by sleeping.

### `packages/content` — `bun test`

- No preload: nothing reads the env. Pure schema tests call `createMetaSchemas()`, `entitySchema()` and `schemaCatalog()` directly; `loadContent()` runs against a real temporary folder from `createContentDir(files)` (`tests/fixtures/content-dir.ts`, with `VALID_SITE` as the base site), removed in `afterEach`. `createRepoSync()` runs the real git CLI against a bare repository in a temp folder reached over `file://` (`tests/fixtures/git-remote.ts`), and an unreachable remote is `127.0.0.1:1`. The disk is local and private to the test and nothing touches the network, so this stays hermetic.
- `packages/api`'s content handler tests (`tests/v1/content/`) build the handler over `createContentReader()` with a fake logger, a temp clone root, an in-memory repository store (`memoryRepositoryStore()`) and, for syncs, a local bare repository over `file://` (`createContentRemote()`), all in `tests/fixtures/content.ts`. The management procedures (`repositories.test.ts`) run against the fake database with a fake reader that records syncs and removals.

### `apps/frontend` — `bun test`, `tests/unit/`

- `bunfig.toml` sets `root = "./tests/unit"`, so `bun test` only discovers the unit suite.
- `tests/unit/setup.ts` (preload) pins `TZ=UTC` registers a happy-dom window at `https://localhost:4321/` and replaces `fetch` with one that answers `null`, before any module loads (Better Auth's client keeps the `fetch` it finds when it is created), so nothing reaches the network; a test that cares about a request spies on it. The URL matters: `history.replaceState` needs a real origin. `tests/unit/bun-env.d.ts` references `bun` types so `astro check` knows `bun:test`, because TypeScript 6 no longer includes every installed `@types/*`.
- Layout:
  - `tests/unit/lib/<topic>/<file>.test.ts` covers `src/lib/<topic>/`.
  - `tests/unit/hooks/<topic>/<hook>.test.tsx` covers `src/hooks/<topic>/`.
  - `tests/unit/components/<path below shared>/<component>.test.tsx` covers `src/components/shared` (`shared/form/dialog/dialog-fields.tsx` → `components/form/dialog/dialog-fields.test.tsx`).
- Render with `@testing-library/react` (`render`, `renderHook`, `act`, `fireEvent`, `screen`), query by role and accessible name, and call `cleanup()` in `afterEach`: `bun test` doesn't clean up on its own. There is no `user-event` and no `jest-dom`.
- Tests of registries (`lib/navigation/app-surfaces`, `lib/navigation/site-nav`, `lib/icons/registry`) assert this repo's surfaces; adding or moving a surface may need its test updated.
- Not covered yet: hooks built on TanStack Query or Better Auth's client, and feature components under `src/features/`.

## Not present

No unit suite in `apps/backend` or in the other `packages/*`, and no integration or end-to-end suite. To add a unit suite, copy an existing setup:

- a `bunfig.toml` limiting discovery to the tests (`root = "./tests"`);
- a preload if the workspace imports `@nonete/env/server` or needs a DOM;
- a `"#tests/*"` import entry in a package;
- `tests/`;
- a `"test": "bun test --only-failures"` script.
