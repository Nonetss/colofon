# Entities on pages

How pages show the catalog, and the pages the platform generates for it. The
component itself (attributes, messages) is in the `colofon-docs` skill,
`references/components.md`.

## Three ways a page uses an entity

| Way | Write | Effect |
| --- | --- | --- |
| A table of a type | `<Entities type="services" group="kind" columns="id,name,host" />` | Rebuilt from the valid entities on every read |
| Cite in the header | `services: [billing-api]`, a header field of `ref`s the site declares in `doc.config.yaml` | Header links; the entity's page lists the page under "Páginas que la citan" |
| Link in the text | `[billing-api](catalog:services/billing-api)`, `[Servicios](catalog:services)` | The entity's page (its `page`) or its catalog page; also cites it |

## Finding the tables

Before changing a field, find every table that names it:
`grep -rn '<Entities type="<type>"' docs`. Change its `columns` and `group`
in the same change.

## Choosing columns and groups

- **`columns` only when the page needs something else than `view.columns`**
  (one more field the page is about). Without it the table follows the
  type, which is what you want on most pages.
- **Include `id` when the id is what the reader types** (a hostname, a value
  written in a file). Skip it when the label (the `title_field`) already says it.
- **`group` on an `enum`** to split long tables by meaning (services by
  `kind`). Blocks follow `values` order; the group field is not repeated as
  a column.
- **Long text columns** (lists, objects, examples) only where the page is
  about them.
- Rows are always sorted by label, and the label links to the entity's
  `page`: keep `page` right so the table leads somewhere useful.

## Citing

- Cite in the header the entities the page **explains** (its subject), so
  the entity's page sends readers to it.
- Link in the text the entity a sentence is **about**; don't link every
  mention.
- Link the type's generated page (`catalog:<type>`) from the page that
  introduces the type, so a reader finds the whole table.

## What breaks a table

| Cause | Reported | Shown |
| --- | --- | --- |
| `type` names no folder | "<Entities type="x">: no hay ese tipo en catalog/ (hay: …)" | A notice |
| A column or group that is no field | "<Entities type="x">: x no tiene el campo y" | The table without it |
| An entity that fails its type | The entity's problem, on the page | The table without that row |
| No valid entity | — | "No hay entradas en <plural>" |

## The generated catalog pages

The platform builds these from the catalog on every read; no MDX is written
for them.

| Route | Shows |
| --- | --- |
| `catalog` | Every type, with how many entities it has and how many have a page |
| `catalog/<type>` | The type's table with its `view.columns`: sorted, filtered per column, paged and exported like any table |
| `catalog/<type>/<id>` | One entity, in the order below |

An entity's page shows, in order:

| Part | What |
| --- | --- |
| Its fields | Each declared field it sets, under its `label`, shown by its kind ([field-kinds.md](field-kinds.md)); then its `source` ("Fuente"); `updated` goes in the header |
| "Página" | The page its first `page` field names, when it has one |
| "Páginas que la citan" | Every page whose header names it in a `ref` field or whose text links to it |
| "Referencias" | For each type with a `ref` field naming it, the table of those entities (a machine's page lists the services that run on it) |
| "Diagramas" | Every diagram that has it as a box |

How readers get there:

- A `catalog:` link leads to the entity's `page` when it has one, otherwise
  to its catalog page; so does each row label of an `<Entities>` table and
  each `ref` cell.
- In `menu.yaml`, `catalog` shows the whole catalog and `catalog/<type>` one
  type. Without `menu.yaml`, the catalog is the sidebar's last section.
- Entity pages are not in the sidebar; type pages are, and search finds
  them. Every generated page has its Markdown for agents, like any page.
