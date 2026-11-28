# The header

The YAML block every page starts with: the five fields every page of every
site has, plus the ones the site declares in `doc.config.yaml` under
`header`. This file is the contract for it.

## An example

```mdx
---
title: La autenticación
description: Cómo se identifica un cliente ante la API de Acme, qué clave usa cada entorno y qué responde cuando falla
services: [billing-api, web-app]
order: 3
updated: 2026-10-15
---
```

`services` here is a header field the site declared under `header`; the
other four are common ones.

## The common fields

Every page accepts these without declaring them:

| Field | Required | Kind | What it is and where it shows | How to fill it |
| --- | --- | --- | --- | --- |
| `title` | Yes | `text` | The page's title, in the sidebar, the page header, the cards and search. | Short, Spanish, a noun phrase ("La autenticación", "Rotar una clave"). If `menu.yaml` sets a title for the page, that one wins (see below). |
| `description` | Yes | `text` | One sentence on what the page holds, under its title, on its card and in search. | Say **what the reader learns or can do**, not "Esta página explica…". |
| `icon` | No | `text` | The page's icon, in the sidebar, the page header and its card. | **Leave it out.** A Lucide icon name (`server`, `map-pin`); a name Lucide doesn't have is reported and not drawn. Icons of the pages the menu shows go in `menu.yaml`. |
| `order` | No | `number` | The page's place in its folder. | On every page that is not a section's `index.mdx`. Pages without it go last, then by title. It orders only within a folder; the top level of the menu is ordered by `menu.yaml`. |
| `updated` | No | `date` | The date of the page's **data**, not of its last edit. | `YYYY-MM-DD`, the day it was last checked against what it describes. After six months the page header shows "Revisar". |

## The menu wins

When `menu.yaml` gives a page a title or an icon, that is the one shown
everywhere, and a header that disagrees is reported. So:

- Put the icons of the pages the menu shows in the menu, and keep `icon` out
  of their headers.
- `title` stays in every header, since it is required. Set a title in the
  menu only when the sidebar needs a different one; the page then shows the
  menu's, and its header must say the same.

## The site's fields

Any other field must be declared under `header` in `doc.config.yaml`, with
its kind and a `description` that says what it is for (`colofon-documentation`
skill, `references/doc-config.md`). Read that block before writing a header.
The «Este sitio» section of `AGENTS.md` says which pages use which, when it
is not obvious.

- A field that is a `ref` (or a `list` of `ref`) **cites catalog
  entities**: each id is checked against the catalog, the header shows the
  entities as links, and each entity's page lists this page under "Páginas
  que la citan". Cite the entities the page **is about**, not every one it
  mentions.
- Ids are the entity file names: `services: [billing-api]` for
  `catalog/services/billing-api.yaml`.
- A field `doc.config.yaml` doesn't declare is reported ("La cabecera no
  admite `…`: solo title, description, icon, order, updated y los campos
  de cabecera de doc.config.yaml"): declare it first, or don't use it.

## Open questions

When the site declares an `open_questions` header field (a `list` of
`text`), what a page can't yet say goes there, one question per item,
instead of a guess in the prose:

```yaml
open_questions:
  - ¿Cuántas peticiones por minuto admite la clave de pruebas?
```

A question round closes them (`colofon-documentation` skill,
`references/question-rounds.md`): each answered question is removed
completely. A site without that field writes a "_Pending: …_" line in the
text instead, and the round finds those too.

## What the platform does with a bad header

- A page without a valid header is still published, titled with its file
  name, and its problems are reported.
- Every field valid on its own is kept; an invalid one is dropped and
  reported with its line.
- Header YAML that doesn't parse is one problem: "La cabecera no es YAML
  válido: …".
- A bad date: "Una fecha AAAA-MM-DD (2026-10-15)".
- A title or icon that differs from the menu's: "title: la cabecera dice
  «…», pero manda menu.yaml («…»)".

## Checks

- `title` and `description` present; `order` unless it is an `index.mdx`; no
  `icon`.
- Quote a value that contains `: ` or starts with `[`, `{` and the like (same
  YAML traps as entities: `colofon-catalog` skill, `references/writing-an-entity.md`).
- Every cited id exists in `catalog/<type>/`.
