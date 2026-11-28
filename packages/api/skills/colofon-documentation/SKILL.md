---
name: colofon-documentation
description: Map and conventions of a colofon content repository as a whole. A decision guide for what goes where and which writing skill to load (colofon-docs, colofon-catalog, colofon-diagrams, colofon-styles, colofon-skills, and the task skills colofon-new-page, colofon-new-diagram, colofon-check, colofon-review, colofon-pending, colofon-questions), the root files doc.config.yaml and menu.yaml, contract names vs the site's own names, where the contract is stated (these skills' references and what the platform validates) and where the site's own conventions are (its declarations and the «Este sitio» section of AGENTS.md), the rules that always apply, how content is validated (editor schemas, the platform's sync and reports) and question rounds (colofon-questions). Use before any change, to check where something belongs, before touching doc.config.yaml or menu.yaml, when the platform reports a problem, and before a question round.
---

# Documentation

A colofon site is **content only**: the pages, data and diagrams of one
documentation site of the colofon platform. The platform (a separate
repository) clones the git repository, reads the site from its **content
root**, validates it against its contract and publishes it. Nothing there is
built or run.

The content root is the top of the git repository, or a folder of it when the
repository is registered with a **content folder** (`docs`, for the
documentation of a code repository). Every path in these skills (`docs/`,
`catalog/`, `menu.yaml`, `questions.md`…) is relative to the content root, so
with a content folder `docs` the home is `docs/docs/index.mdx` of the
repository. When you are asked to document a project from inside its own
code repository, put the site in a folder and tell the user the folder to
type in the platform; see `references/layout.md`, «In a code repository».

## 1. Philosophy

**The skills are the platform's; the site is yours.** The writing skills
(`colofon-documentation`, this one, and every other `colofon-*` skill) are
the same for every colofon content repository: they say how to write
documentation for the platform, never what one site holds. The platform
serves them at `/.well-known/agent-skills/`, and you install them for the
whole user with the setup prompt on the platform's `/me/skills` page (or the
"Configurar tu agente" procedure of its `/llms.txt`). A content repository
**never copies or edits them**: it holds only its content and its
`AGENTS.md`. Their only source is `packages/api/skills/`, in the platform's
repository; they change only there.

- **The contract is stated in these skills' references** and enforced by
  the platform itself. When you need a rule (a header field, a menu key, a
  field kind, a diagram key), read the reference that owns it (section 4);
  the platform's editor schemas and sync reports are its final word
  (section 3).
- **The site is read from its own files.** Which header fields exist
  (`doc.config.yaml`, `header`), the sidebar's groups (`menu.yaml`), the
  catalog types and their fields (`catalog/*/_type.yaml`), its sections
  (`docs/`) and its diagrams (`diagrams/`). Never assume one site's types,
  groups or fields in another.
- **What no file declares is in `AGENTS.md`, section «Este sitio»**: what the
  site documents, its id and naming rules, which page explains what, its
  diagrams and styles, its own procedures. A new convention of the site goes
  there, never into a skill.
- **Two vocabularies.** The contract's names are fixed
  (`references/contract-names.md`). Everything else (type ids, field names,
  values, folders, file names, prose) is the site's own; once it exists it is
  never renamed.

## 2. Mental model

```
this repository                         platform
  doc.config.yaml   site config   ──┐
  menu.yaml         sidebar       ──┤
  docs/**.mdx       pages         ──┼──▶ syncs the repo ──▶ reader, catalog pages,
  catalog/<type>/   data          ──┤    validates it       editor schemas, llms.txt
  diagrams/         diagrams      ──┤
  styles/           own styles    ──┤
  skills/<name>/    served skills ──┘

  AGENTS.md         for you: the rules and «Este sitio»     (never read by the platform)

platform ──▶ /.well-known/agent-skills/ ──▶ colofon-* writing skills, installed for you
```

Declarations (`doc.config.yaml`, `menu.yaml`, each `_type.yaml`) are read
first and, when broken, the last valid version is kept. Content (pages,
entities, diagrams, styles) is checked one by one: a broken one is reported,
the rest published.

`skills/` and the `colofon-*` skills are different things: `skills/` holds
what the platform **serves to agents that read** the site (about the
documented project, so it differs per site); the `colofon-*` skills are what
**you, the agent writing here**, load (the same for every site).

## 3. Where the contract is

| Source | What it settles |
| --- | --- |
| These skills' references (section 4, and each folder skill's) | Every rule: the files, their keys, the field kinds, the header, the components, the diagrams, and how to write well with them |
| The editor schemas at `<site>/api/v1/content/schemas/<slug>` (and `…/<slug>/diagram`) | Which keys, field kinds, icons, ids and paths this repository accepts right now ([validation.md](references/validation.md)) |
| The platform's sync reports (on each page, on the repository's home) | What actually failed, with file, line and message |

The platform is the final word: when a reference and a schema or a report
disagree, follow the platform and tell the user, so the skill gets fixed in
the platform's `packages/api/skills/`. Never guess a rule no reference
states: say what is missing.

## 4. Where to look

Each content folder has its own skill (`colofon-<folder>`); load the one for
the folder you are about to change, plus this one. A task crossing folders
loads several. Repeated tasks have their own skill too, invoked by name
(`/colofon-new-page` in Claude Code).

| Task | Load or read |
| --- | --- |
| Writing, moving or renaming a page under `docs/` | the `colofon-docs` skill |
| Adding or changing a type, a field or an entity under `catalog/` | the `colofon-catalog` skill |
| Drawing, changing or reusing a diagram under `diagrams/` | the `colofon-diagrams` skill |
| Restyling the site's pages with `styles/` (theme variables, a module) | the `colofon-styles` skill |
| Writing a skill under `skills/` for agents that read the site | the `colofon-skills` skill |
| What the site documents, its own conventions and procedures | `AGENTS.md`, «Este sitio» |
| Where a file goes, what each file is, the repository tree, naming, `AGENTS.md` | [layout.md](references/layout.md) |
| `menu.yaml`: its keys, adding an entry, "Otros" | [menu.md](references/menu.md) |
| `doc.config.yaml`: its keys, `header` fields and their kinds, `contract` | [doc-config.md](references/doc-config.md) |
| Which names are the contract's and which are the site's; contract 1 | [contract-names.md](references/contract-names.md) |
| The editor's schemas and settings, the platform's sync, where problems show, final checks | [validation.md](references/validation.md) |
| Running a question round (`colofon-questions`) | [question-rounds.md](references/question-rounds.md) |
| Writing a new page with its header and menu entry | the `colofon-new-page` skill |
| Drawing a new diagram | the `colofon-new-diagram` skill |
| What the platform would report, without editing | the `colofon-check` skill |
| Reviewing one file against these conventions | the `colofon-review` skill |
| What is still open or stale, by section | the `colofon-pending` skill |

## 5. Always true

- **The writing skills are the platform's.** Never copy them into a site's
  repository or edit an installed copy. If one is wrong or missing something,
  tell the user: it is fixed in the platform's `packages/api/skills/` and every agent
  gets it with the next install. A convention of this site goes to
  `AGENTS.md`, «Este sitio».
- **No secret ever enters this repository**, not even in an example: write
  where it lives and which account to use, naming the API, secret or SSH
  server the platform holds it as.
- **Don't rename the contract.** Its names are fixed; translating one breaks
  validation.
- **Declare before use.** An entity field must be declared in its
  `_type.yaml`; a header field under `header` in `doc.config.yaml`.
- **MDX has no code**, and nothing in the prose starts JSX or an expression:
  write component names, `<placeholders>` and braces inside backticks or code
  blocks, never bare in a sentence.
- **YAML wins over MDX.** Every page is shown by `menu.yaml`, none in
  "Otros"; icons of the pages the menu shows go in `menu.yaml`; a title set in
  the menu must match the page's `title`.
- **Every `icon` is a Lucide icon name** the platform knows.
- **One entity per file, one diagram per file.** Structured data goes to the
  catalog; explanations to a page.
- **Ids are lowercase**: digits and hyphens for files and folders; lowercase
  and underscores for field names.
- **Validate before calling it done** (`references/validation.md`).
- **Commits only when the user asks**, one sentence on what changes and why,
  never crediting an AI tool.

## 6. Anti-patterns

| Anti-pattern | Why it fails |
| --- | --- |
| Copying the writing skills into a site's repository, or editing them to fit it | The next install overwrites the installed copy, and the copy in the repository drifts from the platform's; the site's convention goes in `AGENTS.md` «Este sitio» |
| Writing a rule of the contract into `AGENTS.md` or a page instead of reading these skills | Two sources; the copy goes stale first |
| Assuming the types, header fields or menu groups of another site | Each site declares its own: read its `doc.config.yaml`, `menu.yaml` and `_type.yaml` |
| Translating `title`, `catalog/`, `_type.yaml`, or a diagram's `nodes` | The platform no longer reads it; the file fails validation |
| Renaming an existing id, field or folder | Breaks every link, `ref`, `page`, menu entry and header citing it |
| A new folder under `docs/` without a menu entry | Its pages land in "Otros" and are reported |
| Fixing only the file the platform reported | The cause is often a declaration (`_type.yaml`, `doc.config.yaml`, `menu.yaml`) |
| A credential pasted "just for the example" | Content is cloned to servers and read by agents |

## 7. Before finishing

- Every YAML and JSON you touched validates in the editor.
- Every link, `ref`, `page`, menu entry and diagram `entity` or `page`
  points at something that exists, and no page lands in "Otros".
- A convention of the site you added or changed is written in `AGENTS.md`,
  «Este sitio», in the same change; no writing skill was copied or edited.
- No secret anywhere.
