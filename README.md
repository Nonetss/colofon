# Colofon

> Website and user docs (English and Spanish): [nonetss.github.io/colofon](https://nonetss.github.io/colofon/).

**A platform to document systems** (work infrastructure, a personal project or
anything else) that serves **people** and **AI agents** alike.

The name comes from the *colofón*, the last page of a book with the printing
details: it is part of every book and nobody ever reads it, like most
documentation.

The idea comes from documenting the infrastructure at work: with its
`llms.txt`, an agent read the documentation, understood where everything was
and how the team works, and set up Duplicati backups on its own. It worked,
but the structure was improvised (every data catalog grew by hand, with its
own shape and a page made to measure) and the agent had to be given the
Duplicati password. This project aims for the same result with a defined
structure and **without the AI ever seeing a secret**.

### Principles

- **The platform knows nothing about the domain.** The data types (machines,
  services, fruits, suppliers…) and their fields are declared by the content.
  The same platform works for a company's infrastructure or for a greengrocer.
- **Platform and content live in separate repositories.** The logic is updated
  without touching the documentation and vice versa, and whoever writes works
  in a repository with no code. Between them there is a versioned contract
  (`contract: "2"` in `doc.config.yaml`; repositories still on contract 1,
  `plataforma: "1"` with the same keys in Spanish, are still read).
- **Content is text in git.** MDX pages, YAML data and JSON diagrams; git is
  the source of truth, with its history, diffs and review.
- **The backend reads the content live.** Changing the documentation doesn't
  rebuild the site: the backend syncs the repository and serves it. The site,
  the editor and the MCP read the same copy.
- **MDX executes no code.** Only Markdown and the platform's components, with
  no `import`, `export` or expressions: the server that reads the content is
  the same one that holds the secrets.
- **Secrets never leave the vault.** Not in the chat, not in a file the AI can
  read, not in the responses it gets.

### What it does

| Piece | What it is |
| --- | --- |
| Content repositories | MDX pages, a YAML catalog with schemas, diagrams, styles and skills, each in its own git repository, external or hosted on the platform |
| Documentation site | Rendered pages, `menu.yaml`, catalog pages, interactive tables, diagrams and full-text search |
| For AI agents | `llms.txt`, a documentation MCP (read, search and edit) and Agent Skills served by the site |
| Acting without seeing secrets | Personal secrets, registered OpenAPI APIs, SSH servers and hosted MCP servers, used through the same MCP |
| Teams | Organizations to share repositories, secrets, APIs, SSH server groups and MCP servers, and notices between colleagues' agents |

Still to come: importers (the catalog filled from the APIs, without going
through the model), diagrams derived from the catalog and read-only database
connectors.

### The stack

It is a Turborepo monorepo with an Astro frontend and a Hono/oRPC backend
(TypeScript, Bun) behind a Caddy gateway, on PostgreSQL. It was started from
the `stack` template and keeps its packages (`@nonete/*`), conventions and
visual system, so code can move between both repos unchanged. What the
product didn't need was removed: Loki, Tempo and OpenTelemetry (with the
activity log and the trace viewer), and the admin screens for plugins,
sessions, organizations and teams (their API procedures and Better Auth
plugins stay; users manage their own organizations at `/me/organizations`).
The rest of the base (auth, admin panel, typed API, cron scheduler, comments,
entity icons, Docker, OpenSpec) is still available.

The code is in English; the UI copy and the API error messages users see are
in Spanish.

## How it fits together

![The browser only talks to the gateway, which sends the API, git and MCP paths to the backend and everything else to the frontend; the backend uses PostgreSQL and the internal MCP runner](docs/img/architecture.svg)

- **One origin.** The gateway serves the site, the API and the hosted git
  repositories from the same host, so the browser never makes cross-origin
  calls and session cookies just work. It is the only place that maps paths to
  apps (`/rpc/*`, `/api/*`, `/git/*`, `/mcp`, `/mcp/upload`, `/mcp/notices`,
  `/scalar` and `/openapi.json` go to the backend, everything else to the
  frontend); a new public route goes in
  `apps/gateway/routes.caddy` (shared by the production `Caddyfile` and the
  dev `Caddyfile.dev`), never as a published port on another service.
- **In dev, the gateway serves `https://localhost:4321`** over HTTP/2 with a
  local certificate, in front of `astro dev` on `:4320`, so dev routes exactly
  like production and Vite's many unbundled modules share one connection.
- **The backend owns the database and the content.** On startup it applies
  the committed migrations, seeds the admin user, starts the cron scheduler
  and syncs every content repository.
- **Hosted MCP servers run apart.** `apps/mcp-runner` runs them as child
  processes; only the backend reaches it, and it gets neither the database nor
  `.env`.
- **Shared packages are raw TypeScript.** `packages/*` have no build step;
  apps import their source directly.

## Features

### Documentation

- **Content repositories** (`packages/content`): the content contract
  (`doc.config.yaml`, MDX pages, a YAML catalog with per-type schemas),
  validated with Spanish errors per file, line and field. Admins register the
  ones everyone reads; each user adds their own and shares them with their
  organizations
- **Documentation reader**: pages at `/<slug>/<path>`, rendered on the server
  from the MDX without executing anything, with a sidebar of sections and
  pages (from the folders or `menu.yaml`), a repository select ("Todos" or one
  repository), an "En esta página" table of contents and sortable, filterable
  tables; pages can use `<Callout>`, `<Entities>` and `<Diagram>`, and each
  repository can restyle its pages from `styles/`
- **Full-text search** over the pages, from the navbar and from the MCP
- **Catalog pages**: generated without any MDX at `/<slug>/catalog`, one
  table per type and one page per entity with its fields, the pages that cite
  it, the entities pointing at it and the diagrams it appears in
- **Diagrams**: `diagrams/<id>.json` files in three forms: drawn (the
  content places every box, arrow and zone), a self-laid chain, or one of 30
  typed forms the platform lays out from data (flowchart, sequence, timeline,
  Gantt, swimlane, bar, line, Sankey, Wardley map…, each with a complexity
  budget). Drawn as SVG on the server in light and dark, with hover
  highlighting, paths, "what falls with it" and a card per box; boxes and typed
  items can be catalog entities. A `diagrams/<id>.svg` is a hand-drawn
  illustration, read through a whitelist
- **Git hosting**: a content repository can live on the platform itself, at
  `/git/<slug>.git`; admins browse the hosted ones at `/admin/git`
- **Editor autocompletion**: a JSON schema catalog per platform repository at
  `/api/v1/content/schemas/<slug>` for the YAML extension of VS Code / Cursor,
  plus the diagrams' schema at `/api/v1/content/schemas/<slug>/diagram` for
  the editor's own JSON support

### For AI agents

Everything runs as the owner of the user's API key, which can be limited to
some organizations, to their personal resources or to certain kinds of action.

- **Markdown**: every page at `<page>/llm.txt`, and the `/llms.txt` and
  `/<slug>/llms.txt` indexes ([llmstxt.org](https://llmstxt.org))
- **MCP** at `/mcp`: list, search and read the documentation and its catalog,
  manage one's own repositories, and edit and publish documentation with a
  commit, without cloning anything
- **Agent Skills** at `/.well-known/agent-skills/`: the platform's (how to use
  a site and how to write documentation) and each repository's `skills/`
- **Secrets**: the agent writes a request with placeholders; the platform
  fills them in, sends it and masks the response
- **APIs**: HTTP APIs registered from their OpenAPI documents, called by
  operation with the credential kept on the platform
- **SSH**: run commands on registered servers without seeing the password or
  key
- **Hosted MCP servers**: admins install stdio MCP servers on the platform and
  agents use them through Colofon's MCP
- **Team notices**: a user warns their colleagues' agents before touching
  something shared

Secrets, APIs and SSH need `SECRETS_ENCRYPTION_KEY`; hosted MCP servers need
the MCP runner configured. Without them those features are off.

### The base

- **Astro + TailwindCSS**: SSR frontend with React islands and shadcn/ui (`base-nova` on Base UI), light/dark/system theme
- **Hono + oRPC**: type-safe RPC and OpenAPI endpoints (`/rpc/v1`, `/api/v1`), versioned routing, CSRF protection, admin-only API docs at `/scalar`
- **Better Auth**: email/password (plus optional OIDC), sessions, global admin role, organizations and teams with access control, API keys
- **Drizzle + PostgreSQL**: schema per domain; committed migrations applied automatically when the backend starts
- **Cron scheduler**: persistent jobs that run cron-eligible API procedures, managed through the API (`/scalar` for admins); the content sync runs every five minutes
- **Comments and entity icons**: threaded comments and custom icons over any resource
- **PWA**: installable, with a web manifest and a service worker
- **Bun + Turborepo**: package manager and monorepo task runner
- **Biome**: linting and formatting
- **OpenSpec** (`openspec/`): spec-driven documentation of every capability

## What's in the app

Every page except login and signup requires a session.

| Route | What it is |
|---|---|
| `/` | The "Todos" home: every content repository the user can read, with its description and top-level sections; redirects to `/<slug>` when the selected scope is one repository or there is only one |
| `/<slug>` | A repository's home (its `docs/index.mdx`) |
| `/<slug>/<path>` | A documentation page, with breadcrumbs, previous/next and its table of contents; admins also see the page's problems |
| `/<slug>/catalog`, `/<slug>/catalog/<type>`, `/<slug>/catalog/<type>/<id>` | The generated catalog pages: every type, a type's table and an entity's page |
| `/llms.txt`, `/<slug>/llms.txt`, `<page>/llm.txt` | The indexes and the Markdown of every page, for AI agents (session or API key). Without a credential, `/llms.txt` only explains how to connect |
| `/login`, `/signup` | Sign in and create an account (email/password, plus OIDC when configured) |
| `/me`, `/me/api-keys` | The account (name and password) and the user's API keys, with their limits |
| `/me/repositories`, `/me/organizations` | The user's own repositories and git credentials, and their organizations, members and invitations |
| `/me/secrets`, `/me/apis`, `/me/ssh` | The secrets, APIs, SSH credentials and servers their agent may use |
| `/me/mcp` | Admin only: the hosted MCP servers |
| `/me/avisos`, `/me/skills` | Notices sent and received, and the text that installs the skills in an AI |
| `/admin/users`, `/admin/api-keys` | Admin only: users, and the admin's own API keys as a table |
| `/admin/content` | Admin only: the platform's repositories as cards, with their sync state, sync button and editor catalog URL |
| `/admin/git`, `/admin/git/[repo]` | Admin only: the hosted repositories, and a code screen to browse each one's branches, folders and files |
| `/scalar` | Interactive API docs (admin) |

The navbar search (`⌘K` / `Ctrl+K`) jumps to any page and, once you type,
searches the documentation of the selected repository (of every one under
"Todos"). Admins reach `/admin` from "Administración" in the account menu.

## Content

A content repository looks like this; the platform imposes only its shape,
the page header fields and the field types:

```txt
documentacion/
├── doc.config.yaml        # name, contract version (contract: "2"), extra header fields
├── menu.yaml              # optional: the sidebar's groups, which win over page headers
├── docs/                  # MDX pages; each folder is a section with its index.mdx
├── catalog/
│   └── maquinas/
│       ├── _type.yaml     # the type's schema
│       └── nas.yaml       # one entity per file; the file name is its id
├── diagrams/              # optional: <id>.json diagrams or <id>.svg illustrations, shown with <Diagram id="…" />
├── styles/                # optional: CSS applied over the platform's on this repository's pages
├── skills/                # this site's own agent skills
├── .vscode/settings.json  # optional: editor autocompletion from the platform (below)
└── AGENTS.md, .agents/    # optional: instructions for the agents that write it; the platform never reads them
```

Admins register repositories for everyone at `/admin/content`; any user adds
their own at `/me/repositories`. Each one has a name, a slug (its name in URLs,
fixed once created), a source, a ref and optionally a content folder, so a
project can keep its documentation in a subfolder such as `docs/`:

- **External URL**: a git URL (GitHub, Gitea…); a private one clones with a
  saved git credential, or with a token in the URL, which the platform never
  shows or logs. The form lists the remote's branches and content folders. A
  user's repository must use `https://` and a public host, unless the host is
  in `TRUSTED_GIT_HOSTS`.
- **Hosted on the platform**: the platform is the git server. Clone and push
  to `<origin>/git/<slug>.git`; each push to the ref's branch syncs it at
  once. **There are no credentials**: anyone who reaches the platform can
  clone and push, `--force` included.

The backend keeps a clone of each repository in `.content/<id>/` (the
`content_data` volume in Docker) and syncs it on startup, every five minutes,
when it is created or its URL or ref changes, and from its card. If a commit
leaves the content invalid, it keeps serving the last valid version. Hosted
repositories are bare repos in `.hosted/<id>/` (the `hosted_data` volume):
that may be the only copy of their history, so back it up.

For editor autocompletion, the content repository commits a
`.vscode/settings.json` (recommending `redhat.vscode-yaml`) that points at its
catalog; copy the exact URL from the repository's card. Two settings: the YAML
extension takes the catalog (every type's fields, `enum` values, the ids a
reference accepts, page paths, `menu.yaml` entries, icon names), and the
diagrams, which are JSON, get their schema through the editor's own JSON
support:

```jsonc
{
  "yaml.schemaStore.url": "https://<site>/api/v1/content/schemas/<slug>",
  "json.schemas": [
    {
      "fileMatch": ["/diagrams/*.json"],
      "url": "https://<site>/api/v1/content/schemas/<slug>/diagram"
    }
  ]
}
```

A diagram can also name that URL as its first key, `"$schema"`. Nothing is
generated or committed: a new type, entity or page shows up after the next
sync. In a multi-folder workspace the settings go in the workspace's, since
the YAML extension doesn't read them from each folder's `.vscode/`; the YAML
one replaces the public SchemaStore catalog in that window. In dev the
extension doesn't trust the local CA of `https://localhost:4321`: set
`"http.proxyStrictSSL": false` in the editor's **user** settings (it is
ignored in `.vscode/`) and remove it once the catalog comes from production.

More in the [content guide](https://nonetss.github.io/colofon/docs/content/) and, in
Spanish, in [`docs/docs/contenido/`](docs/docs/contenido/index.mdx).

## The API

`packages/api` holds the oRPC router, mounted by the backend twice:

- **`/rpc/v1/...`**: the RPC protocol the frontend uses through its typed
  client (`orpc.v1.<feature>.<method>()`). Reads go out as `QUERY`, writes as
  `POST`.
- **`/api/v1/...`**: the same procedures as plain HTTP (OpenAPI), for scripts
  and other services. The document is at `/openapi.json` and the docs at
  `/scalar`. The reader's images are served from
  `/api/v1/docs/<slug>/files/<path>` (a path under the repository's `docs/`).

Each feature lives in `packages/api/src/v1/<feature>/`, built around
`input.ts`, `output.ts`, `handler.ts` and `router.ts`;
`packages/api/src/v1/router.ts` lists them all. The MCP server lives next to
them, in `packages/api/src/v1/mcp/`.

Every procedure is built from a builder, which decides who may call it:
`publicProcedure`, `protectedProcedure` (any signed-in user),
`sessionProcedure` (signed in from the browser, never with an API key),
`adminProcedure` (global `admin` role), `adminSessionProcedure` (an admin from
the browser), `permissionProcedure` (an organization permission) and
`cronProcedure` (only the scheduler, never over HTTP). Callers authenticate
with the session cookie, a Bearer token or an `x-api-key` header.

## Auth and access

- **Better Auth** (`packages/auth`) handles sign-up, sign-in and sessions, with
  the `admin`, `organization` (teams and dynamic access control) and
  `api-key` plugins. Generic OIDC sign-in is enabled when its three env vars
  are set.
- **Global admin**: users with the `admin` role see `/admin` and the API docs.
  The first admin is created on backend startup from `ADMIN_EMAIL` /
  `ADMIN_PASSWORD` (idempotent by email).
- **Organizations** carry their own roles and permissions, checked by
  `permissionProcedure`. Any user creates them and invites people at
  `/me/organizations`.
- **API keys** act as their owner unless limited. Whoever holds one can do
  with it whatever it allows, including running SSH commands, so limit the
  ones you hand to agents.

## Cron jobs

`packages/cron` is an in-process scheduler that runs inside the backend. A job
calls an API procedure that is marked cron-eligible, with a payload, on a cron
expression, impersonating the user who owns it.

- **Code-declared jobs**: a procedure can declare its own schedule in its
  `cronMeta`. They are synced on startup, run as the seeded admin and are
  read-only (the API refuses to edit them). The content sync (`Sincronizar
  contenido`) is one; its outcome shows per repository in `/admin/content`.
- **Manual jobs**: created by admins through the `v1.cron` endpoints (try them
  at `/scalar`), choosing a handler and a payload that matches its input
  schema. There is no web interface for jobs.
- Each run is stored with its result or error, and `cron.watchRuns` streams
  run changes over SSE.

The scheduler is single-instance by design: run one backend replica.

## Logging

`packages/logger` gives every workspace the same pino logger: pretty output in
dev, JSON lines in production. Every HTTP request gets a request id that all
its log lines carry; the backend logs each one when it completes, with its
status, latency and user. Logs go to stdout only: there is no log shipping,
tracing or observability UI.

## Project Structure

```txt
colofon/
├── apps/
│   ├── frontend/       # Astro app (TypeScript, Bun)
│   ├── backend/        # Hono + oRPC API, MCP, cron scheduler and git server (TypeScript, Bun)
│   ├── mcp-runner/     # Internal service that runs the hosted MCP servers
│   ├── site/           # Static project website, published to GitHub Pages
│   └── gateway/        # Caddy: public HTTP entry point (not a workspace)
├── packages/           # Shared TypeScript libraries (bun workspaces, @nonete/*)
│   ├── api/            # oRPC contract + handlers, versioned per-feature
│   ├── auth/           # Better Auth config and permissions
│   ├── content/        # Content contract, catalog loader, editor schemas, clones and git hosting
│   ├── cron/           # Scheduler and cron job service
│   ├── db/             # Drizzle schema, migrations, seed
│   ├── env/            # @t3-oss/env-core validated env access
│   ├── logger/         # Shared pino logger
│   └── config/         # Shared tsconfig base
├── docs/               # This project's documentation, as a colofon content repository (Spanish)
├── openspec/           # Capability specs (openspec/specs) and change proposals
└── scripts/
    ├── setup-dev.sh    # Generates the local root .env with real secrets
    ├── bootstrap.sh    # Interactive installer: .env + docker compose (prod)
    └── set-version.sh  # Sets the app version before tagging a release
```

The frontend groups code by domain under `apps/frontend/src/features/<domain>/`
(one folder per use case: `overview`, `detail`…), with reusable UI in
`src/components/ui` (shadcn) and `src/components/shared`. Page identity
(title, label, icon, nav placement) is declared once in
`src/lib/navigation/app-surfaces.ts`.

Imports: `@nonete/<pkg>` between workspaces, `#…` subpath imports (each
package's `package.json` `imports`) inside a package, and `@/…` inside an app.

## Getting Started

Requirements: [Bun](https://bun.sh) 1.4.2, `git`, `openssl`, Docker (for the
dev PostgreSQL and the containerized stacks) and a PostgreSQL database for
development (see [Database](#database)).

```bash
git clone https://github.com/Nonetss/colofon.git
cd colofon
bun install
bun run setup:dev   # writes the root .env with real secrets and the admin seed
bun run dev         # Docker dev stack at https://localhost:4321
```

Then sign in as the admin `setup:dev` printed and register a content
repository at `/admin/content`.

### Configuration

The whole repo is configured from one `.env` at the repo root; every app,
package, script and compose file reads it, and `packages/env` validates it on
startup. `.env.example` documents every variable with its default. The ones
that matter most:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | Better Auth base URL (the public origin, like `CORS_ORIGIN`) and signing secret |
| `CORS_ORIGIN` | The public origin the browser uses |
| `BACKEND_URL` | Where the frontend reaches the backend |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The admin seeded on startup |
| `OIDC_*` | Optional OIDC sign-in |
| `SECRETS_ENCRYPTION_KEY` | Encrypts secrets and credentials; losing it makes them unreadable |
| `MCP_RUNNER_URL`, `MCP_RUNNER_TOKEN` | Where the backend reaches the MCP runner, and the token it sends |
| `TRUSTED_GIT_HOSTS` | Internal git hosts users may add repositories from |

Content repositories are not configured in `.env`: they are database rows
managed in the web. `setup:dev` leaves an existing `.env` untouched
unless you pass `--force`, and prints the admin credentials it generated.

### Database

Development runs its own PostgreSQL 17. `bun run dev` starts it as the stack's
`db` service and points the backend at it; for native dev, `bun run
postgres:start` publishes the same database on `localhost:5432`, the
`DATABASE_URL` of `.env.example`. Both keep their data in the `db_data` volume,
so they share it; `bun run dev:down -v` deletes it. There is no manual schema
step: on startup the backend applies the committed migrations from
`packages/db/src/migrations/` and creates the admin user from `ADMIN_EMAIL` /
`ADMIN_PASSWORD`. After changing the schema in `packages/db/src/schema/`,
generate a migration with `bun run db:generate`, review it, commit it and
restart the backend.

### Run everything

```bash
bun run dev        # Docker dev stack with hot reload (PostgreSQL and the gateway included); Ctrl+C stops
bun run dev:local  # the same apps natively through Turbo; also run `bun run gateway`
                   # plus `bun run postgres:start`
```

- App: [https://localhost:4321](https://localhost:4321), the dev gateway (HTTPS + HTTP/2) and the only port dev exposes. It routes `/rpc`, `/api`, `/git`, `/mcp`, `/scalar` and `/openapi.json` to the backend and everything else to `astro dev`, exactly like production.
- API docs: [https://localhost:4321/scalar](https://localhost:4321/scalar) (admin session)
- Behind the gateway: the backend on `:3000` and `astro dev` on `:4320`. In the Docker dev stack they are only on its private network. In native dev they are host processes on those ports, but sign-in only works through `:4321`.

#### Trust the local certificate (once)

The dev gateway signs `https://localhost:4321` with Caddy's local certificate
authority, kept in the `colofon-dev_gateway_data` Docker volume so it survives
restarts. After the gateway has started once:

```bash
bun run dev:cert   # writes caddy-local-root.crt (git-ignored) at the repo root
```

Import that file as a trusted certificate authority in your browser (Chrome:
`chrome://certificate-manager` → custom/local certificates → import as a
trusted authority; Firefox: Settings → Privacy & Security → Certificates →
View Certificates → Authorities → Import, trusting it for websites) and reload.
Removing the volume (`bun run dev:down -v`) creates a new CA that has to be
imported again.

### Develop in Docker (hot reload)

```bash
bun run dev        # build, start and watch; Ctrl+C stops
bun run dev:down   # remove the dev containers
```

`compose.dev.yml` runs the frontend (`astro dev` on `:4320`) and the backend
(`bun --hot`) from `apps/*/Dockerfile.dev`, the MCP runner, the gateway with
`apps/gateway/Caddyfile.dev` and `db` (PostgreSQL). As in production, **only the gateway publishes a port**
(`https://localhost:4321`). The apps and PostgreSQL stay on the stack's private
network and reach each other by service name: compose overrides `BACKEND_URL` and
`DATABASE_URL`, and everything else comes from the root `.env` unchanged.
`docker compose watch` copies your edits into the containers:

| You edit | What happens |
|---|---|
| `apps/*/src`, `apps/frontend/public`, the `packages/*/src` the frontend uses | synced, hot reload picks it up |
| the `packages/*/src` the backend uses | synced, the backend restarts (`bun --hot` doesn't reload them) |
| `apps/frontend/astro.config.mjs`, `apps/gateway/Caddyfile.dev`, `apps/gateway/routes.caddy` | synced, that service restarts |
| `package.json`, `bun.lock` | the affected images rebuild |

- It publishes `4321`, which native dev's gateway also uses: run one or the other, not both.
- The frontend's Vite dependency cache lives in the `frontend_vite_cache` volume, so restarts don't re-optimize; `bun run dev:down -v` resets it (and the gateway's CA).
- Requires Docker Compose ≥ 2.23.1 (`watch`).

## Deployment

### Docker Compose (local, builds from source)

- Config: `compose.yml` builds `frontend`, `backend`, `mcp-runner` and `gateway` from their own `apps/*/Dockerfile`, and runs `db` (PostgreSQL). Only the gateway publishes a port: the site is at `http://localhost:${FRONTEND_PORT:-4444}`.
- Build images: `bun run docker:build`
- Start: `bun run docker:up`
- Logs: `bun run docker:logs`
- Stop: `bun run docker:down`

Environment variables come from the root `.env` (`env_file:`), with
container-networking values (service hostnames, ports, the database URL)
overridden in the compose file.

### Docker Compose (production, prebuilt images)

- Config: `compose.prod.yml` pulls the prebuilt `frontend`, `backend`, `mcp-runner` and `gateway` images, plus `db` (Postgres)
- Images are built by `.github/workflows/docker-build.yml` on pushes to `main`, which rebuilds only the images whose code changed, natively for `amd64` and `arm64`, and pushes them to the GitHub Container Registry as multi-arch images
- Only the gateway publishes a port (`FRONTEND_PORT`, default `4444`): it serves the site, the backend API and the hosted git repositories on one origin. A reverse proxy in front of the stack targets that port
- One `.env` next to `compose.prod.yml` supplies every service's configuration. It belongs to the deployment directory, not to a dev checkout
- Volumes: `db_data` (PostgreSQL), `content_data` (disposable clones, rebuilt by the next sync), `hosted_data` (the hosted repositories: back it up) and `mcp_data` (the MCP servers' folders and package caches)

For a fresh server, `scripts/bootstrap.sh` is a standalone installer: it
prompts for the public URL and admin credentials, generates `.env`, downloads
`compose.prod.yml` if missing, and can start the stack:

```bash
curl -fsSL https://raw.githubusercontent.com/Nonetss/colofon/main/scripts/bootstrap.sh | bash
```

Session cookies are `Secure`, so outside `localhost` the stack must be served
over https for sign-in to work.

## Checks and Formatting

- `bun run check`: Biome format + lint
- `bun run format`: Biome format only
- `bun run check-types`: TypeScript (tsc / astro check)
- `bun run test`: the unit tests of `packages/api`, `packages/content`, `packages/cron`, `apps/frontend` and `apps/mcp-runner` (`bun test`, no database or network needed)
- `bun run tailwind:check`: Tailwind class linting (`tailwint`)

There are no git hooks.

## Available Scripts

- `bun run dev`: Start the Docker dev stack with hot reload (`compose.dev.yml`); `dev:down` removes it
- `bun run dev:local`: Start all applications natively through Turbo (needs `bun run gateway` for `https://localhost:4321`)
- `bun run dev:frontend` / `dev:backend` / `dev:site`: Start a single app
- `bun run gateway`: Start the dev gateway in front of the native apps (`https://localhost:4321`)
- `bun run dev:cert`: Export the dev gateway's local CA root to `caddy-local-root.crt`, to trust in the browser
- `bun run build`: Build all applications
- `bun run setup:dev`: Generate the local root `.env`
- `bun run postgres:start` / `postgres:stop`: Only the dev PostgreSQL container on `127.0.0.1:5432` (`db-native`), for native dev
- `bun run db:push` / `db:generate` / `db:custom` / `db:migrate` / `db:studio`: Drizzle schema commands
- `bun run icons:catalog`: Regenerate the Lucide icon catalog used by the entity icon picker
- `bun run check` / `bun run format`: Biome formatting and linting
- `bun run test`: Unit tests
- `bun run tailwind:check` / `tailwind:fix`: Tailwind class linting
- `bun run docker:build` / `docker:up` / `docker:down` / `docker:logs`: Local Docker Compose (`compose.yml`)

## Working on the repo

- **Spec first.** Changes go through OpenSpec: `openspec new change <name>`,
  then proposal → specs and design → tasks → implementation, and finally the
  specs are synced and the change archived (`/opsx:propose`, `/opsx:apply`,
  `/opsx:archive` in Claude Code).
- **Commits** follow Conventional Commits: `type(scope): short imperative summary`
  (`feat(frontend): …`, `fix(api): …`, `docs(openspec): …`).
- **Migrations** are generated, reviewed and committed by hand; coding agents
  never generate or edit them.
- **Before writing** a component, hook or procedure, look for an existing one
  in `components/ui`, `components/shared`, `src/hooks`, `src/lib` and the API
  routers.

## Documentation

- [nonetss.github.io/colofon](https://nonetss.github.io/colofon/): the project website and user docs, in English and Spanish (`apps/site`)
- [`docs/`](docs/README.md): how colofon works inside and how to work with it, in Spanish. It is a colofon content repository: register this repository with content folder `docs` to read it on the platform
- [`VISION.md`](VISION.md) and [`TODO.md`](TODO.md): what the project is for, the design decisions and what is left to do, in Spanish
- `openspec/specs/`: one spec per capability, the authoritative description of expected behavior; finished changes are kept in `openspec/changes/archive/`. `openspec validate --specs --strict` checks they stay well-formed
- `AGENTS.md`: normative conventions for contributors and coding agents
- `.agents/skills/stack/`: the project skill (workspaces, commands, env, Docker, API layering and frontend structure)
- `DESIGN.md` / `PRODUCT.md`: visual system and product context, used by the `impeccable` design skill

## License

Copyright (C) 2026 Nonete.

Licensed under the [GNU Affero General Public License v3.0](LICENSE)
(`AGPL-3.0-only`). See [`NOTICE`](NOTICE).
