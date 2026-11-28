# Validation

Content is checked twice: by the editor while you write, against schemas the
platform serves, and by the platform on every sync. Those two are the
contract's final word: when a reference of these skills and the platform
disagree, the platform is right; tell the user so the skill gets fixed.

## In the editor

`.vscode/settings.json` (committed) holds two settings:

| Setting | Validates | Needs |
| --- | --- | --- |
| `yaml.schemaStore.url` → `https://<platform>/api/v1/content/schemas/<slug>` | `doc.config.yaml`, `menu.yaml`, every `_type.yaml`, every entity | Red Hat's YAML extension (`redhat.vscode-yaml`) |
| `json.schemas` with `fileMatch: ["/diagrams/*.json"]` → `…/schemas/<slug>/diagram` | Every diagram JSON | Nothing: the editor's own JSON support |

They point at the platform and the slug this repository is registered
under: copy the exact address from the repository's card in `/admin/content`.
The schema catalog is served without signing in.

| Where the setting goes | When |
| --- | --- |
| The repository's `.vscode/settings.json`, committed | A repository of its own; whoever clones it gets completion |
| The **repository's** `.vscode/`, not the content folder's, with `**/diagrams/*.json` as the diagrams' `fileMatch` | The site lives in a folder of a code repository |
| The workspace settings | A multi-root workspace: the YAML extension ignores the setting in a folder's `.vscode/` |

What the editor knows:

| File | Completion and checks |
| --- | --- |
| `doc.config.yaml` | Every key and the field kinds of `header` |
| `menu.yaml` | Every key, the paths an entry can name, icon names |
| `_type.yaml` | Every key, the field kinds, the types a `ref` can point at, icon names |
| An entity | Its type's fields with descriptions, each `enum`'s values, the ids each `ref` accepts, the pages a `page` can name |
| `diagrams/*.json` | Every key, the entities and pages a piece can link, types, shapes and colours |

- Nothing is generated or committed: a new type, entity or page shows in the
  suggestions **after the sync that brings it**. Until then, a `ref` to an
  entity you just created is marked; that is expected before the push. If it
  still doesn't show after the sync, reopen the file or reload the window.
- The setting replaces SchemaStore's public catalog in that window: files
  like `compose.yml` lose their completion while it is on.
- The catalog exposes names, descriptions, ids and page paths; never a
  page's text, an entity's values or the repository's URL.
- In development the editor doesn't trust the local certificate:
  `"http.proxyStrictSSL": false` in the **user** settings (never in
  `.vscode/`), or point at production.
- Pages (`.mdx`) are not validated by the editor: only the platform checks
  them.

## On the platform

A sync happens on every push to a hosted repository, every five minutes and
at start-up for an external one, and on **Sincronizar** in `/admin/content`.
Each sync leaves the platform's clone exactly as the branch is; if the remote
doesn't answer, the last copy keeps being served and `/admin/content` shows
the error. Each sync reads in two steps:

1. **Declarations** (`doc.config.yaml`, `menu.yaml`, each `_type.yaml`). If
   one is broken, the last valid declarations are kept and each problem
   logged; nothing else changes until it is fixed.
2. **Content** (pages, entities, diagrams), each on its own: a broken one is
   reported and the rest published. A broken page still shows what can be
   read; a broken entity drops out of every table; a broken diagram shows a
   notice.

## Where problems show

| Where | What | Who |
| --- | --- | --- |
| Above the page's body | That page's problems: file, line, message (header, MDX, links, components, menu overrides, "Otros") | Admins only |
| The repository's home | `menu.yaml`, the diagrams, `styles/`, `skills/`, files under `docs/catalog/`, folders with former Spanish names, contract 1 | Admins |
| The log | Every problem, once per commit, with repository and file | Whoever runs the platform |
| `/admin/content` | A sync that failed (remote unreachable) | Admins |

Messages are Spanish and quoted in the folder skills' references (`colofon-docs`:
`mdx.md`, `links.md`, `header.md`; `colofon-catalog`: `writing-an-entity.md`;
`menu.md` and `contract-names.md` here). Files the platform never reads
(`AGENTS.md`, `CLAUDE.md`, `questions.md`, `.vscode/`) are never reported:
a badly written `AGENTS.md` only makes the agent work worse.

## Reading a report

| The report is on… | Look first at |
| --- | --- |
| Every page at once | `doc.config.yaml` (`header`) or a `_type.yaml` that broke |
| Every entity of a type | Its `_type.yaml` (a new required field, a renamed one) |
| A table missing rows | The entities that fail their type |
| A page's header field | `doc.config.yaml` declares it? the cited id exists? |
| The home, about the menu | `menu.yaml` entries vs the folders of `docs/` |

## Before finishing

- Every YAML you touched validates in the editor (modulo ids that only exist
  after the sync).
- Every link, `page` field, `ref`, menu entry and diagram `entity` or `page`
  points at something that exists.
- No page lands in "Otros".
- No MDX outside backticks reads as code (`colofon-docs` skill, `references/mdx.md`).
- After the push and sync, if the user asks, the changed pages show no
  problem to an admin. Don't probe the running platform yourself unless asked.
