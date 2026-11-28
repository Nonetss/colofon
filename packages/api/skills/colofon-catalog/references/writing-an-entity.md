# Writing an entity

One YAML file per entity in its type's folder, with only the fields its type
declares (its fields and their kinds: [writing-a-type.md](writing-a-type.md),
[field-kinds.md](field-kinds.md)). An entity that fails its type is left out
of every table and reported; the rest of the catalog is published.

## An entity

```yaml
# catalog/services/billing-api.yaml → id: billing-api
name: Billing API
kind: api
host: app-01
endpoints:
  - path: /invoices
    public: true
  - path: /internal/sync
    public: false
page: services/billing
source: manual
updated: 2026-10-15
```

## The id

- **The file name is the id:** lowercase, digits and hyphens, no accents.
  Otherwise: "El nombre del fichero es el id: en minúsculas, sin acentos y con
  guiones (c11-sonic)".
- **`.yaml`, never `.yml`** ("La extensión es .yaml, no .yml").
- A file starting with `_` is not an entity (that is how `_type.yaml` hides).
- Pick the name the thing already has when there is one (a hostname, a
  stack's name, the value as written in a file), following the id rule the
  type's `description` or `AGENTS.md` («Este sitio») gives; otherwise a short
  name in the language of the existing ids. The id is what `catalog:` links,
  `ref` fields and diagrams name: don't rename it lightly.

## Fields

- **Only the fields the type declares**, and every required one. An unknown
  field fails the entity.
- **One fact per field, one line per value.** A value is a table cell.
- Values meant to be read (`purpose`, `meaning`) are sentences in the site's
  prose language, without a final period; `enum` values are exactly as
  declared.
- No field the type doesn't have, even "for later": declare it first.

## Provenance: `source` and `updated`

Every entity accepts them without declaring them:

- `source`: where the data was read from: the panel, API or command (`github`,
  `kubectl`), or `manual` when it is written by hand. When the entity and its
  source disagree, the source wins: correct the entity. Which sources a site uses is in
  `AGENTS.md` («Este sitio»).
- `updated:` the date the entity was **last checked against its
  source**, `YYYY-MM-DD`. Update it whenever you re-check, even with no
  change.

## References: `ref` and `page`

| Kind | Write | Must exist |
| --- | --- | --- |
| `ref` | The target's id: `host: app-01` | `catalog/<a>/<id>.yaml` |
| `page` | A page path under `docs/`, no `.mdx`, no `docs/`: `page: services/billing`, `page: services` for a section's `index.mdx` | `docs/services/billing.mdx`, `docs/services/index.mdx` |

A `ref` makes the target's generated page list this entity under its
references; a `page` makes this entity's label and `catalog:` links lead to
that page instead of its generated catalog page
([entities-tables.md](entities-tables.md)).

## YAML traps

Quote the value when it:

- contains `: ` → `purpose: "La entrada pública: el balanceador"`;
- starts with `<` (`tag: "<Callout>"`), or with `[`, `{`,
  `*`, `&`, `!`, `%` or `@`, which YAML reads as syntax; a `<` mid-string
  (`path: diagrams/<id>.json`) needs nothing;
- reads as `yes`, `no`, `on`, `off`, `null` or a number → `value: "true o
  false; …"`;
- is a port with a slash → `"53:53/udp"`.

Dates are always `YYYY-MM-DD`, unquoted. The editor marks every one of these
as you type.

## Lists of objects

```yaml
# catalog/services/billing-api.yaml (part)
endpoints:
  - path: /invoices
    public: true
  - path: /internal/sync
    public: false
```

Each item has exactly the `object`'s `fields`, all required unless declared
`optional`. A `list` of scalars is a YAML list: `tags: [billing, public]`.

## Then

- Cite the entity from the page that explains it (a header field the site
  declares in `doc.config.yaml`, or a `catalog:` link), and point its
  `page` field there when the type has one.
- No secret in any field, not even provisionally.
