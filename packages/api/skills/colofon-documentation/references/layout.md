# Layout

What goes where in a content repository, and what the platform does with
each file.

```
doc.config.yaml          # the site: name, contract version, extra header fields
menu.yaml                # the sidebar's groups
docs/
├── index.mdx            # the home
├── <page>.mdx           # a page at the top level
└── <section>/           # a section: index.mdx plus its pages (and img/)
catalog/
└── <type>/              # one folder per type the site declares
    ├── _type.yaml       # its declaration
    └── <id>.yaml        # one entity per file
diagrams/
├── <id>.json            # a diagram, drawn by hand or of a type
└── <id>.svg             # an illustration drawn by hand
styles/
└── <module>.css         # optional: the site's own styles, one file per module
skills/
└── <name>/SKILL.md      # optional: served to agents that read the site
AGENTS.md                # for you: the rules and «Este sitio»
CLAUDE.md                # only @AGENTS.md
.vscode/settings.json    # the platform's schema catalog for the editor
README.md
```

All of the above is relative to the **content root**: the top of the
repository, or the folder it is registered with.

## The files

| Path | Kind | Required | What it holds | Skill or reference |
| --- | --- | --- | --- | --- |
| `doc.config.yaml` | declaration | yes | The site's name, the contract version, the extra header fields | `doc-config.md` |
| `menu.yaml` | declaration | no | The sidebar as groups of pages, folders and catalog pages; it wins over the page headers | `menu.md` |
| `catalog/<type>/_type.yaml` | declaration | no | A catalog type: its fields and its table | `colofon-catalog` |
| `docs/**/*.mdx` | content | yes | The pages, MDX without code; `docs/index.mdx` is the home, each folder a section | `colofon-docs` |
| `catalog/<type>/<id>.yaml` | content | no | One entity of a type; the file name is its id | `colofon-catalog` |
| `diagrams/<id>.json` | content | no | A diagram, drawn by hand or of a type the platform lays out, shown with `<Diagram>` | `colofon-diagrams` |
| `diagrams/<id>.svg` | content | no | An illustration drawn by hand, cleaned and painted with the theme's colours | `colofon-diagrams` |
| `styles/<module>.css` | content | no | The site's own styles, one file per platform module, cleaned and applied over the platform's | `colofon-styles` |
| `skills/<name>/SKILL.md` | agents | no | A skill the platform serves to agents that read the site | `colofon-skills` |

- **Declarations** are read first: they say what the rest may contain. When
  one is broken, the platform keeps serving the last valid version of all of
  them, so a typo never takes the site down.
- **Content** is read with the pages, each file on its own: a broken page,
  entity, diagram or module is reported and the rest is published.
- **Never read by the platform:** `AGENTS.md`, `CLAUDE.md`, `questions.md`,
  `.vscode/`, `README.md` and anything outside the folders above. They are not
  validated, not published and change nothing on the site. A link from a page
  to one of them is reported as broken ("… queda fuera de docs/"): name it in
  backticks instead.
- **Reserved:** `docs/catalog/` is where the platform generates the catalog's
  pages; a page there is reported and not published.
- **Former names:** the folders and files contract 1 named in Spanish
  (`catalogo/`, `_tipo.yaml`, `diagramas/`, `estilos/`) are no longer read;
  each one a repository still holds is reported on its home with the new name
  (`contract-names.md`, «Contract 1»).

Which sections, types, diagrams and styles this site has: the tree itself,
its declarations and `AGENTS.md`, «Este sitio».

A site's repository holds no skills for the agent that writes it: the
`colofon-*` writing skills are installed from the platform (below). Their
source is the platform's repository, in `packages/api/skills/colofon-*/`.

## In a code repository

The documentation of a project can live inside the project's own repository
instead of a repository of its own. Put the whole tree above in one folder
(`docs/` is the usual one) and register the repository with that folder as
its **content folder**:

```
src/ ...                         # the project's code
docs/                            # ← the content folder: type `docs`
├── doc.config.yaml
├── menu.yaml
├── docs/index.mdx               # the home (the folder docs/ inside it)
├── catalog/
└── diagrams/
```

- The platform still clones the whole repository; it reads only the content
  folder. Files outside it (code, the project's own `README.md`,
  `.github/`) are never read and never reported.
- The folder is a plain relative path (`docs`, `site/docs`): no `..`, no
  leading `/`, no segment that starts with a dot. In the platform's form it
  is a select of the folders holding a `doc.config.yaml` at the chosen
  branch, so commit and push the site before registering it. A folder missing
  from the branch, or pointing outside the repository, shows the site as
  «Sin contenido todavía».
- Problems are named with paths relative to the content folder.
- Editor settings go in the repository's `.vscode/`, not the content folder's:
  the schema catalog is the same, and the `json.schemas` entry for diagrams
  must match at any depth (`**/diagrams/*.json`); see `validation.md`, «In the
  editor».
- `AGENTS.md` and `CLAUDE.md` of the project stay where the project has them;
  the site's own conventions, «Este sitio», go in the one that already
  exists, under their own heading.

## Where does it go?

| You have… | It goes in | Skill |
| --- | --- | --- |
| An explanation, a procedure, a decision | A page in `docs/<section>/` | `colofon-docs` |
| Facts that repeat with the same shape (machines, services, files…) | An entity in `catalog/<type>/` | `colofon-catalog` |
| How things connect, a flow, values to compare | A file in `diagrams/` shown with `<Diagram>` | `colofon-diagrams` |
| A new page or folder the sidebar must show | An entry in `menu.yaml` | `references/menu.md` |
| A new field every page header may carry | `header` in `doc.config.yaml` | `references/doc-config.md` |
| Another colour, font or look for a piece of the site's pages | A theme variable or a module in `styles/` | `colofon-styles` |
| What agents that read the site should know about the documented project | A served skill in `skills/<name>/` | `colofon-skills` |
| A convention of this site for **you**, the agent writing here | `AGENTS.md`, «Este sitio» | — |
| An image a page shows | `docs/<section>/img/` next to the page | `colofon-docs` |
| Unanswered questions for a round | `questions.md` at the content root, temporarily | `references/question-rounds.md` |

## The writing skills

- The `colofon-*` skills are the platform's: it serves them at
  `/.well-known/agent-skills/` (the ones with `references/` as `.tar.gz`
  archives), and the setup prompt on its `/me/skills` page installs them for
  the whole user. Never copy them into a site's repository or edit an installed
  copy; a problem with one goes to the user, to be fixed in
  the platform's `packages/api/skills/`.
- Running the setup again refreshes them when the platform's index shows
  another digest.
- The site's own conventions go in `AGENTS.md`, «Este sitio» (below).
- `CLAUDE.md` only imports `AGENTS.md`: never add instructions to it.

## `AGENTS.md` and `CLAUDE.md`

The only files a site needs for the agent that writes it. Both are optional
and the platform never reads them; how to write with the contract stays in
the writing skills, never here.

| File | What it holds |
| --- | --- |
| `AGENTS.md` | What applies to **every** task: the rules that never break, which skill to load per folder and, under «Este sitio», what no YAML declares: what the site documents, how its ids are formed, which page explains what, its diagrams and styles, its own procedures and the platform's address |
| `CLAUDE.md` | Only the line `@AGENTS.md`, so Claude Code reads the same text as every other agent |

The header fields, menu groups and catalog types are never copied into it:
the agent reads them from `doc.config.yaml`, `menu.yaml` and each
`_type.yaml`. Nothing in either file is a secret: they are cloned and read
like the pages.

```markdown
# AGENTS.md

Content repository of the Acme API documentation. Content only: the
platform clones it, validates it and publishes it.

## Writing skills

Before writing, load `colofon-documentation` and the skill of the folder
you are about to touch (`colofon-docs`, `colofon-catalog`…).

## Hard rules

- The writing skills are the platform's: never copy them here.
- Never write a secret.
- Don't rename the contract.
- Every page is shown by `menu.yaml`.

## Este sitio

- The platform: https://docs.example.com (repository `acme-api`).
- An endpoint's id is its operation id, lowercased with hyphens.
- Every sequence diagram's id starts with `flow-`.
```

## Naming

- Files and folders: lowercase, digits and hyphens (`getting-started.mdx`).
  They are the URL and the path other pages link to.
- Pages, entities, diagrams and served skills have their own naming rules in
  their folder's skill (`colofon-docs`, `colofon-catalog`, `colofon-diagrams`, `colofon-styles`, `colofon-skills`),
  and the site may narrow them in `AGENTS.md`, «Este sitio» (an entity's id
  is the hostname, a diagram's id starts with its area…).
- Which names are the contract's and can't change: `contract-names.md`.
- The menu, its groups and its entries: `menu.md`.
