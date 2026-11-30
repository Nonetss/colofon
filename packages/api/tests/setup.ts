import { mock } from "bun:test"

import { fakeDb } from "#tests/fixtures/db"

/**
 * Preloaded before every test file (`bunfig.toml`). Importing the procedure
 * builders pulls in `@nonete/auth` and `@nonete/db`, which validate
 * `@nonete/env/server` on import. These values satisfy that validation and
 * are overwritten, not defaulted: turbo passes the shell's real env through,
 * and a unit test must never reach a real database or integration.
 */
const placeholders = {
  NODE_ENV: "test",
  // Port 1 on loopback refuses connections, and `@nonete/db` is replaced by
  // the fake below, so nothing ever dials it.
  DATABASE_URL: "postgres://unit-test:unit-test@127.0.0.1:1/unit_test",
  BETTER_AUTH_SECRET: "unit-test-secret-at-least-32-characters-long",
  BETTER_AUTH_URL: "http://localhost:3000",
  CORS_ORIGIN: "http://localhost:4321",
}

/**
 * Optional vars that switch on external integrations or skip validation.
 * Set to "" rather than deleted: `@nonete/env/server` loads the root `.env`
 * with dotenv, which refills unset vars but never overrides a set one, and
 * `emptyStringAsUndefined` then reads "" as unset.
 */
const cleared = [
  "SKIP_ENV_VALIDATION",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
  "ADMIN_NAME",
  "OIDC_CLIENT_ID",
  "OIDC_CLIENT_SECRET",
  "OIDC_DISCOVERY_URL",
  "SECRETS_ENCRYPTION_KEY",
  "MCP_RUNNER_URL",
  "MCP_RUNNER_TOKEN",
]

Object.assign(process.env, placeholders)
for (const name of cleared) process.env[name] = ""

// `mock.module` holds for the whole run, so each process-wide boundary is
// replaced once, here, with a shared fake the tests reconfigure and reset; a
// per-file mock would leak into other files. The env fixture is imported
// dynamically: a static import would validate the env before the
// placeholders above are in place.
mock.module("@nonete/db", () => ({
  db: fakeDb.db,
  createDb: () => fakeDb.db,
  closeDb: async () => {},
}))

const { testEnv } = await import("#tests/fixtures/env")
mock.module("@nonete/env/server", () => ({ env: testEnv }))

// Handlers publish live changes through a bound notifier; the recording one
// keeps audience queries off the fake database's queue.
const { bindLiveNotifier } = await import("#v1/live/notifier/notifier")
const { recordingLiveNotifier } = await import("#tests/fixtures/live")
bindLiveNotifier(recordingLiveNotifier)
