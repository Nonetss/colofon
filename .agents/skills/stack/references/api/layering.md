# Backend API layering (`packages/api`)

The package root holds infrastructure shared by every API version:

- `context.ts` builds the oRPC `Context` (`{ user, session, headers, requestId }`) from the Hono context set by the auth session middleware and the request logger, plus the request's logger under `@orpc/pino`'s symbol. Read the logger with `getRequestLogger(context)`. The cron scheduler adds `cron: { jobId, jobName }`; HTTP contexts never carry it, and cron contexts have no `requestId` or logger.
- `errors.ts` defines one `errorMap` (every standard oRPC code, `BAD_REQUEST` … `GATEWAY_TIMEOUT`, each with its default message) wired once in `index.ts`, plus one `errors` constructor map (`createORPCErrorConstructorMap(errorMap)`, from `@orpc/contract`). The map declares no HTTP status: oRPC v2 maps codes to statuses in the handlers, whose default `COMMON_ERROR_STATUS_MAP` covers every code, and error bodies carry `code`, `message` and `data` but no `status`. Throw with `errors.UNAUTHORIZED()` etc. — never `new ORPCError(...)` directly. Messages the UI shows are Spanish (`errors.NOT_FOUND({ message: "Comentario no encontrado" })`). Which code to throw: `references/api/http-semantics.md`.
- `index.ts` exports the procedure builders and the meta plugins built with `defineMeta`. Every middleware passed to `o.middleware` is a named function expression (`async function requireAdmin({ context, next })`), never an anonymous arrow, so an error's stack trace names it (`tests/index.test.ts` checks it). `cronMeta`/`getCronMeta` and `getAccessMeta` (its `accessMeta` stays private). Each builder stamps `access` — never set it by hand:

| Builder | Access |
| --- | --- |
| `publicProcedure` | no auth |
| `protectedProcedure` | any signed-in user; `UNAUTHORIZED` otherwise |
| `sessionProcedure` | a signed-in user acting from the browser: `UNAUTHORIZED` without session, `FORBIDDEN` when the request carries an `x-api-key` header (Better Auth turns a key into a session indistinguishable from a sign-in). For what an agent holding a key must not do: managing API keys (`v1.apiKey`; `v1.organization` is `adminSessionProcedure`, and Better Auth's `/api/auth/*` refuses a key too, `src/lib/auth/api-key-gate.ts`), managing secrets (`v1.secret`) and SSH credentials, servers and groups (`v1.sshCredential`, `v1.sshServer`, `v1.sshGroup`; the MCP saves servers and groups through their store functions instead) |
| `adminProcedure` | global `user.role === "admin"` (`UNAUTHORIZED` without session, `FORBIDDEN` otherwise) |
| `adminSessionProcedure` | an admin acting from the browser: `sessionProcedure`'s API-key refusal plus the admin role (`FORBIDDEN` for either). For what only an admin may do and an agent holding their key must not: installing the hosted MCP servers over REST or RPC (`v1.mcpServer`; the MCP's `mcp_save_config` is the one way a key does it) |
| `permissionProcedure(resource, action)` | organization-scoped permission via Better Auth `hasPermission` in the session's active organization; global admins bypass it. Resources/actions come from `appStatements` in `packages/auth/src/permissions.ts` |
| `cronProcedure` | reachable only from the in-process scheduler |

- **API key scopes.** A key may be limited to some of its user's organizations, with or without their own resources, and to some permissions of the catalog in `shared/api-keys/scope.ts` (stored in the key's `metadata`; none means unlimited). `createContext` loads it into `context.apiKey`. `protectedProcedure`, `adminProcedure` and `permissionProcedure` refuse a limited key as `FORBIDDEN` unless the procedure declares what a key needs with `.meta(keyAccess("docs" | "<permission>"), openapi({...}))` and the key holds it (`adminProcedure` needs `admin`); a procedure without `keyAccess` is closed to limited keys. A procedure an agent should reach through a key declares it (`tests/v1/key-access.test.ts` pins the MCP's).
- **Reading through organizations.** A store that finds what is shared with the caller takes a `Viewer` (`shared/api-keys/request.ts`, built with `viewerOf(context)`; a bare user id reads with no key) and joins `member` with `viewerMembership`, keeps the caller's own out with `notOwnedBy` and returns nothing early when `reachesNoOrganization` (`shared/api-keys/membership.ts`). Lists of the caller's own resources go through `ownRowsOf(viewer, rows)`, since a key without personal resources reaches its user's own only through an organization in scope.

- `shared/` holds cross-feature helpers, one subfolder per topic (never loose files at its root):
  - `shared/lists/`: `pagination.ts` (`paginate`, `paginateWithTotal`, keyset cursor codec, `paginationLimit`/`paginationCursor`, the `sortedCursor` codec and `sortedPaginationCursor`), `sorted-keyset.ts` (`cursorFor` plus `sortedKeyset` re-exported from `@nonete/db/sorted-keyset`: caller-ordered keyset pages, `references/api/sorted-lists.md`) and `search.ts` (inputs and `likePattern` for `search` procedures, see `references/api/free-text-search.md`).
  - `shared/procedures/`: `dates.ts` (`toIso`, `toIsoOrNull`), `not-found.ts` (`assertFound`), `session.ts` (`requireUserId`, `usesApiKey`), `outcome.ts` (`Outcome` and `outcomeOf`, what an MCP executor answers instead of throwing) and `docs.ts` (a procedure's OpenAPI summary/description/tags and input JSON Schema, used by cron discovery).
  - `shared/organizations/`: `rules.ts` (organization slug, invitation lifetime, built-in role names) and `shares.ts` (which organizations an owner may share a repository, secret, hosted MCP server, SSH credential or SSH server group with, and `sharedAddress`, the `<organization>/<name>` address of anything shared).
  - `shared/ssh/`: an SSH credential's encrypted secret (`credential-secret.ts`) and the credentials shared with a user (`credential-sharing.ts`, with `assertSshEnabled`), used by `ssh-credential`, `ssh-server` and `ssh-group`.
  - `shared/git-credentials/access.ts`: the saved git credential a repository clones with, used by `content`, `content-editing` and `git-credential`.
- `lib/` holds infrastructure, grouped the same way: `lib/auth/` (`api-key-gate.ts`, the guard of Better Auth's routes; `permissions.ts`, the organization permission check), `lib/crypto/cipher.ts` (the secrets cipher), `lib/http/` (what every outgoing HTTP request shares: `request.ts` with the methods, forbidden headers and JSON types, `send.ts` that sends one without redirects and with a time and size budget, `mask.ts` that hides the values a response echoes), `lib/ssh/` (`client.ts`, the SSH client; `auth.ts`, the login attempts of a credential: a password answers `password` and `keyboard-interactive`, a key `publickey`, only what the server offers; `keys.ts`, host-key fingerprints and private-key parsing).
- `router.ts` assembles the top-level `appRouter` by nesting each version's router under its own key (`v1: v1Router`) — the only place a new version gets wired in.
- `lifecycle.ts` exports the async `closeStreams()`, which the backend's shutdown awaits before the HTTP drain. It calls each version's own `src/<version>/lifecycle.ts`, which ends that version's streams that outlive their requests (today the `v1.cron.watchRuns`/`watchJobs` watchers and the MCP exchanges still open). A feature that adds such a stream registers its closer in its version's `lifecycle.ts`, never in `apps/backend`. A new version adds one call here.

- `server.ts` re-exports what the backend mounts and starts (the git endpoint, the MCP's HTTP handler and request executor, the editor schema path, the first content sync, the cron run and startup checks). The backend imports this package only through its root modules (`context`, `router`, `lifecycle`, `server`), never a `v1/` path: a feature that needs the backend to mount or start something exports it through `server.ts`.

Procedure metadata (`cron`): see `references/cron-and-mcp/cron.md`.

## Before adding a procedure or helper

Search what exists first; don't add a near-duplicate.

- **Procedures**: `src/v1/router.ts` lists every feature; each `src/v1/<feature>/router.ts` lists its procedures with `.meta(openapi({ summary, description, tags }))`. `rg -n "summary:" packages/api/src/v1` gives a quick index. If one covers the need, call it from the client; if one is close, extend it (an optional filter, an extra output field) rather than adding a sibling, unless the method or access would differ.
- **Helpers**: reuse `src/shared/*` (lists and pagination, procedure helpers, organization rules and shares, the SSH and git credential helpers) and `src/lib/*` (infrastructure several features use: auth guards, the secrets cipher, outgoing HTTP, the SSH client), and the builders in `src/index.ts`. A helper only one feature uses stays in that feature's folder; move it to the matching topic folder of `src/shared/` (or `src/lib/` for infrastructure) when a second feature needs it, never import it from another feature's files. Two deliberate exceptions:
  - `content` is the base the content-reading features build on: `docs`, `skills` and `content-editing` may import its public modules `clones/reader.ts` (the reader over the clones), `repositories/store.ts` (finding rows, `repositoryStore`), `repositories/editing.ts` (who may edit), `git/hosting.ts`, `git/trusted-hosts.ts`, `input.ts` and `runtime.ts` (the running reader and hosted root), never its `handler.ts` or `methods/`.
  - `v1.secret.purgeUsage` also purges the SSH log through `sshServerHandler.purgeUsage()`: the job's handler key is stored in `cron_job`, so both logs share it.
- **Where a new procedure goes**: the feature whose data it reads or writes (its `router.ts`, `input.ts`, `output.ts`, `handler.ts`), or a new feature folder wired into `src/v1/router.ts`. Model it on the closest existing procedure of the same kind (list, search, create, toggle…).

## Features

Everything version-specific lives under `src/<version>/` (currently only `src/v1/`). Every procedure belongs to a **feature**, colocated under `packages/api/src/<version>/<feature>/`, one file per concern:

- `<feature>/input.ts` — zod request schemas, exported as `<feature>Input` keyed by method (e.g. `apiKeyInput.create`). Only present when procedures take input.
- `<feature>/output.ts` — zod response schemas, exported as `<feature>Output` keyed by method.
- `<feature>/handler.ts` — business logic, exported as `<feature>Handler` keyed by method. Each method takes a single options object, `async ({ context, input }: { context: Context; input?: z.infer<typeof <feature>Input.<method>> }) => ...` (omit what it doesn't use) — no other param shapes. Calls into `@nonete/auth` / `@nonete/db` etc. live here, never in the router.
- `<feature>/router.ts` — oRPC wiring only, exported as `<feature>Router`: builder → `.meta(openapi({ summary, description, tags, method, successStatus? }), cronMeta(...)?)` → `.input(...)` (if any, called once: v2 stacks repeated `.input`/`.output` calls) → `.output(...)` → `.handler(({ context, input }) => featureHandler.method({ context, input }))`. Choosing `method` and `successStatus`: `references/api/http-semantics.md`.
- `<feature>/events.ts` — only in a feature that streams events: its publisher and every event it carries. See "Event streams" below.
- `<feature>/runtime.ts` — only when a feature's handlers need live instances built once for the running app (a store over the database, a reader over the clones, process-wide roots): the instances the routers and `server.ts` import (`v1/content/runtime.ts`, `v1/cron/runtime.ts`; `docs`, `skills` and `content-editing` each build theirs in their own `runtime.ts` over the content reader). Factories stay in `handler.ts`, so tests build their own instances; routers never build a handler themselves.
- `src/<version>/router.ts` nests each feature's router under its own key (`apiKey: apiKeyRouter`, `health: healthRouter`).
- `packages/api/tests/v1/<feature>/handler.test.ts` — the unit tests of the handler, written with it (`references/writing-unit-tests.md`). A feature isn't done without them.

### Feature folders

A feature's root holds only those standard files (`input`, `output`, `handler`, `router`, and `events`/`runtime` where they apply) plus at most one other module (`release/feed.ts`, which `scripts/set-version.sh` writes; `skills/archive.ts`; `entity-icon/targets.ts`). Any more modules go into subfolders named after the concern they group, never loose beside the standard files. The names used today:

- `store/`: the feature's rows beyond the handler and who may use them (`openapi/store/{apis,access}.ts`, `ssh-server/store/{servers,access}.ts`, `ssh-group/store/groups.ts`, `mcp-server/store/{servers,access}.ts`).
- `mcp/`: what only the documentation MCP uses: the executor bound to one caller and its helpers (`openapi/mcp/{executor,tickets}.ts`, `ssh-server/mcp/{executor,command}.ts`, `ssh-group/mcp/executor.ts`, `mcp-server/mcp/{executor,masking}.ts`).
- A domain folder for everything else: `openapi/document/` (reading the document, its operations, the document a save stores) and `openapi/credential/` (the credential's secret, the stored credential under an update); `secret/access/` (origins and sharing) and `secret/request/` (the `request` tool's placeholders, plan and execution); `mcp-server/runner/` (the runner client and the configuration it runs); `cron/scheduler/` (discovery and startup); `live/notifier/` (the live notifier and who sees a change); `docs/text/` (the Markdown and `llms.txt` builders, which the frontend imports by path); `content/clones/`, `content/git/`, `content/repositories/` and `content/methods/` (below).
- A handler too long for one file keeps `handler.ts` as the factory and splits its methods by group into `methods/`: `content/handler.ts` builds `createContentHandler` from `methods/schemas.ts`, `platform.ts`, `own.ts` and `shared.ts`, all over `methods/deps.ts`.

Tests mirror the source tree: `tests/v1/<feature>/<subfolder>/<module>.test.ts` for a module in a subfolder, `tests/shared/<topic>/…` and `tests/lib/<topic>/…` for the shared ones.

`src/v1/mcp/` is not a feature: it holds the documentation MCP, outside `appRouter` (`references/api/mcp.md`), grouped the same way (`endpoints/`, `server/`, `tools/`, `shared/`, `clients/`). Routes come from the router keys; `content` is the one feature that sets `openapi({ path })` (with the `/v1` prefix), because its public schema URLs are part of a contract with editors.

OpenAPI `summary`/`description`/`.describe()` texts are English.

## Event streams

A feature whose procedures push events over SSE keeps the same file split and adds `events.ts`. Example: `src/v1/cron/events.ts`.

- `<feature>/events.ts` — the feature's single in-memory `MemoryPublisher` (`@orpc/publisher/memory`) and the type of every event it carries, in one `<Feature>Events` map. Fixed names for global events (`"run-changed"`, `"list-changed"`). Template-literal channel families for scoped ones (``[channel: `job:${string}`]: JobMessage``), so each family keeps its own payload type and a subscriber can only reach its own channel. The module also holds:
  - **Publish functions** (`publishCronRunChange`, `publishCronJobsChange`), called by whatever produces the change: a handler, the scheduler wiring in `apps/backend`, a registry. Never by a router.
  - **Subscribe helpers.** Pass `maxBufferedEvents: Number.POSITIVE_INFINITY` when every event matters (lifecycle edges): the publisher's default of 100 drops the oldest events for a slow reader.
  - **A shutdown `AbortController`** combined with the caller's signal, and a `close<Feature>Events()` that aborts it, registered in `src/<version>/lifecycle.ts` (see the root files above).
  - **State on `globalThis`**, so `bun --hot` doesn't leave publishers and subscribers on different instances.
  - Everything is in memory, which assumes a single backend instance.
- `<feature>/output.ts` — each stream's event union as a `z.discriminatedUnion("type", …)` whose members carry `.describe()`, exported next to the method's `eventIterator(<union>)` output. When events are not replayed, the first event is `subscribed` (optionally with a snapshot), so the client refetches on it.
- `<feature>/handler.ts` — the stream as an `async function*` method. It subscribes before yielding its first event: the publisher registers listeners synchronously, so a snapshot taken right after, with no `await` in between, can't miss a change. It ends quietly when the caller leaves or the backend shuts down: the subscription throws the abort reason, which is caught and returned on, not rethrown.
- `<feature>/router.ts` — a read is declared `GET`, with no `cronMeta`. The `description` says what each event means and whether anything is replayed.
- Tests live in `packages/api/tests/v1/<feature>/` like any handler's. A test that calls the shutdown closer goes last in its file, because the abort holds for the whole process.
- The frontend follows a stream with `keepConnected` (`apps/frontend/src/lib/orpc/event-stream.ts`), refetching on `subscribed` and reconnecting with backoff.

### Live changes (`v1/live/`)

What other people, tabs and agents change reaches the open pages of everyone who sees it through one stream per user, `v1.live.watch` (`sessionProcedure`, `GET`): `subscribed`, then `changed` with the topics (`liveOutput.topic`: `notices`, `ssh`, `apis`, `secrets`, `repositories`, `mcp-servers`, `organizations`). Events carry no data; the page refetches.

- A write that changes what someone other than the caller sees publishes through `liveNotifier()` (`v1/live/notifier/notifier.ts`), in the handler or in the store function the handler and the MCP executor share, **after** the write succeeds, never inside a transaction or on a refusal or dry run.
  - `publish({ users?, targets?, topics })` runs in the background and never throws: it adds to `users` everyone who sees each `LiveTarget` now (a resource: its owner and the members of every organization it is shared with; an organization: its members, `notifier/audience.ts`).
  - A write that can take visibility away (a delete, a share replacing the set, a member leaving, an organization deleted) reads `await liveNotifier().audience(targets)` **before** it and passes the result as `users`, so those who lose access are told too.
  - A new shareable resource kind adds its `LiveTarget` kind and share query in `audience.ts`.
- Tests: the preload binds `recordingLiveNotifier` (`tests/fixtures/live.ts`), so audience queries never use the fake database's queue. Assert `liveCalls.published`/`liveCalls.audience`, set what `audience` answers with `setLiveAudience`, and call `resetLive()` in `beforeEach`. The notifier and the audience queries have their own tests in `tests/v1/live/`.

## Tests

Every new or changed handler method gets its tests in `packages/api/tests/v1/<feature>/handler.test.ts` in the same change: happy path, each error code it throws, and the rows it writes. A new `src/shared` helper gets `tests/shared/<helper>.test.ts`. What to assert and the recipe: `references/writing-unit-tests.md`; the fake database and fixtures: `references/testing.md`.

## Wiring rules

- Intra-feature imports use the version-scoped path (`import { apiKeyInput } from "#v1/api-key/input"`).
- Shared modules (`context.ts`, `errors.ts`, `index.ts`, `shared/*`, `lib/*`) are reached via the unversioned `#*` alias (`import type { Context } from "#context"`), never copied into a version folder.
- Client calls and HTTP paths always carry the version: `orpc.<version>.<feature>.<method>()`, `/rpc/<version>/<feature>/<method>`, `/api/<version>/<feature>/<method>` — the segment comes from the top-level `appRouter`'s nesting, not a hardcoded prefix in `apps/backend`. A new version is a new `src/<version>/` folder plus one key in the package-root `router.ts`; existing versions are never touched.

Guides (Spanish): `docs/human/backend-api.md`.

## Private content repositories

A `content_repository` row with an `owner_id` belongs to one user. The admin procedures (`listRepositories`, `createRepository`…) act on `audienceFilter("platform")` rows only; a user manages theirs through `v1.content.*My*` (`protectedProcedure`s that scope by `ownerId`, external HTTPS URLs only). Its owner shares it with organizations they belong to through `v1.content.shareMyRepository` (a `sessionProcedure` replacing the `content_repository_share` rows); `sharedRepositoriesOf` (`v1/content/handler.ts`) counts a share only while both the reader and the owner are members of that organization, and `v1.myOrganization` deletes a member's shares with the organization when they leave or are removed. Anything that reads content for a caller goes through `RepositoryAudience` (`v1/content/clones/reader.ts`); the public editor-schema endpoints use `"platform"`.

Organizations have two features: `v1.organization` (admin-only, any organization) and `v1.myOrganization` (a signed-in user's own organizations from `/me/organizations`, `sessionProcedure`s, `NOT_FOUND` outside the caller's memberships, the role rules in its handler). The slug rules, the invitation lifetime and the built-in role names they share live in `src/shared/organizations/rules.ts`.

A repository's content folder (`content_path`, `path` in the procedures) is validated by `contentPathProblem` (`@nonete/content`) on input and resolved, symlinks followed and kept inside the clone, by `resolveContentRoot` on every read; code that reads a site's files uses the reader's `contentRoot`, never the clone folder.

The form's folder select reads `listContentFolders` / `listMyContentFolders` (`QUERY`, tree-only fetch, at most 50 folders holding a `doc.config.yaml`); the owner's version applies the same URL rules and `checkRemote` as the branches before fetching.
