import { GlobalRegistrator } from "@happy-dom/global-registrator"

/**
 * Preloaded before every test file (`bunfig.toml`). Registers a happy-dom
 * window, served from the dev origin so `history`/`location` behave like the
 * app's, so hooks and components render with `@testing-library/react`, and
 * pins the timezone so date formatting doesn't depend on the machine (it is
 * already `bun test`'s default; this guards against a `TZ` from the shell).
 */
process.env.TZ = "UTC"
GlobalRegistrator.register({ url: "https://localhost:4321/" })

/**
 * The suite never reaches the network. This replaces `fetch` before any module
 * loads, because some clients keep the one they find when they are created
 * (Better Auth's). A test that cares about a request spies on it as usual.
 */
globalThis.fetch = Object.assign(async () => Response.json(null), {
  preconnect: () => {},
})
window.fetch = globalThis.fetch
