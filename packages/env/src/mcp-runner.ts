import { resolve } from "node:path"
import { createEnv } from "@t3-oss/env-core"
import { config } from "dotenv"
import { z } from "zod"

// The MCP runner's env: only what it reads. It never declares the backend's
// variables (database, auth, secrets key), so its processes can't get them
// from here. Like the server env, native dev reads the root `.env`, two
// levels above the runner's cwd; containers get only these from compose.
config({ path: resolve(process.cwd(), "../../.env"), quiet: true })

export const env = createEnv({
  server: {
    // The token the backend sends in `Authorization: Bearer`, the same value
    // as the backend's MCP_RUNNER_TOKEN. Without one the runner still starts,
    // for installs that don't use hosted servers, and refuses every request.
    MCP_RUNNER_TOKEN: z.string().min(32).optional(),
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
  },
  runtimeEnv: process.env,
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
})
