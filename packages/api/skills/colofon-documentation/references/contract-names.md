# Contract names and the site's names

The platform reads a fixed set of names, all in English: files and folders,
the keys and fixed values of the YAML files, a diagram's keys and the
components' attributes. They must be written exactly so, or the content stops
validating. Everything else is the site's own.
This is contract 2 (`contract: "2"` in `doc.config.yaml`); a repository still
on contract 1 (`plataforma: "1"`) writes the same keys in Spanish («Contract
1», below). The platform itself checks every name: its editor schemas and its
sync reports (`validation.md`).

## The contract's names

| Where | Contract names |
| --- | --- |
| Files and folders | `doc.config.yaml`, `menu.yaml`, `docs/`, `index.mdx`, `catalog/`, `_type.yaml`, `diagrams/`, `styles/` and its modules (`theme.css`, `page.css`, `controls.css`, `code.css`, `tables.css`, `diagrams.css`, `images.css`, `callouts.css`, `sections.css`), `skills/` |
| `doc.config.yaml` | `name`, `description`, `contract`, `header` |
| `menu.yaml` | `sections`, `title`, `icon`, `description`, `pages`, `path` |
| `_type.yaml` | `name`, `plural`, `icon`, `description`, `title_field`, `fields`, `view`, `columns` |
| A field | `type`, `optional`, `description`, `label`, `values`, `to`, `of`, `fields` |
| Field kinds | `text`, `number`, `integer`, `boolean`, `date`, `url`, `email`, `ip`, `page`, `enum`, `ref`, `list`, `object` |
| Every page header | `title`, `description`, `icon`, `order`, `updated` |
| Every entity | `source`, `updated` |
| A diagram (JSON) | `type`, `variant`, `title`, `desc` and its form's keys: `width`, `height`, `nodes`, `edges`, `zones`, `notes` drawn by hand, `items` and `links` in a chain, its type's keys with a `type` (`colofon-diagrams` skill) |
| Links | `catalog:` followed by a type, or a type and an id |
| Component names and attributes | `Callout` (`type`, `title`), `Entities` (`type`, `columns`, `group`), `Diagram` (`id`) |

What each one means is in the skill that owns it:

| Names | Where they are explained |
| --- | --- |
| The files and folders | `layout.md`, «The files» |
| `doc.config.yaml` and `menu.yaml` | `doc-config.md`, `menu.md` |
| `_type.yaml` and a field | `colofon-catalog` skill, `references/writing-a-type.md` |
| The field kinds | `colofon-catalog` skill, `references/field-kinds.md` |
| The page header's fields | `colofon-docs` skill, `references/header.md` |
| The components and their attributes | `colofon-docs` skill, `references/components.md` |
| A diagram's keys and its types | `colofon-diagrams` skill |

## The site's names

Everything the contract doesn't fix belongs to the site, which picks it
once and keeps it:

| What | Where the site's names are |
| --- | --- |
| Type ids (folders of `catalog/`) and their field names | `catalog/*/_type.yaml` |
| Enum values | The `values` of each `enum` field |
| Header fields | `header` in `doc.config.yaml` |
| Folders under `docs/`, file names, entity and diagram ids | The tree itself |
| Titles, values meant to be read, prose, menu groups | The pages, entities and `menu.yaml` |

Prose, titles and values meant to be read are Spanish, like the platform's
own interface. The language of ids, field names and folders is the site's
choice, written down in `AGENTS.md`, «Este sitio» (often English). Whatever
it is, an existing name keeps its language.

## Traps

| Trap | Why |
| --- | --- |
| `catalog/` (contract, the data) vs a section of `docs/` about the data | `docs/catalog/` is reserved for the generated pages: never create it |
| `type` in `<Entities type="…">` and `<Callout type="…">` vs a field's `type` | The attribute names a catalog type or a callout kind; in a YAML field, `type` is the field kind |
| `title_field` (a type's: which field names each entity) vs `label` (a field's: how the reader names it) | Two keys, two places; a site field may also be named `label` or `tag` |
| A Spanish key (`titulo`, `campos`, `tipo: texto`) | That is contract 1: in a `contract: "2"` repository it is an unknown key |
| A site field named `page` (a `page`) vs `pages` (a menu key) | Same idea, different owners |
| `.yml` | Only `.yaml` is read |

## Contract 1

Contract 1 named the same keys and fixed values in Spanish. The platform
still reads it and publishes as before, but reports on the repository's home
that it is superseded. Nothing else differs: folders, files, diagrams,
components, ids, field names and pages stay as they are.

A repository follows **one** contract, the one `doc.config.yaml` names: a
contract 2 key in a contract 1 repository is reported, and a Spanish key in a
contract 2 repository is an unknown key.

| Where | Contract 2 | Contract 1 |
| --- | --- | --- |
| `doc.config.yaml` | `name`, `description`, `contract: "2"`, `header` | `nombre`, `descripcion`, `plataforma: "1"`, `cabecera` |
| `menu.yaml` | `sections`, `title`, `icon`, `description`, `pages`, `path` | `secciones`, `titulo`, `icono`, `descripcion`, `paginas`, `ruta` |
| `_type.yaml` | `name`, `plural`, `icon`, `description`, `title_field`, `fields`, `view.columns` | `nombre`, `plural`, `icono`, `descripcion`, `etiqueta`, `campos`, `vista.columnas` |
| A field | `type`, `optional`, `description`, `label`, `values`, `to`, `of`, `fields` | `tipo`, `opcional`, `descripcion`, `etiqueta`, `valores`, `a`, `de`, `campos` |
| Field kinds | `text`, `number`, `integer`, `boolean`, `date`, `page`, `list`, `object` | `texto`, `numero`, `entero`, `booleano`, `fecha`, `ficha`, `lista`, `objeto` |
| Every page header | `title`, `description`, `icon`, `order`, `updated` | `titulo`, `descripcion`, `icono`, `orden`, `actualizado` |
| Every entity | `source`, `updated` | `fuente`, `actualizado` |
| Folders and files | `catalog/`, `_type.yaml`, `diagrams/`, `styles/` | `catalogo/`, `_tipo.yaml`, `diagramas/`, `estilos/` |

- `url`, `email`, `ip`, `enum` and `ref` are the same in both.
- `etiqueta` was two things: on a type, the field that names each entity
  (now `title_field`); on a field, how the reader names it (now `label`).
- The `fuente` and `actualizado` columns of `vista.columnas` become `source`
  and `updated`.
- The Spanish folders and `_tipo.yaml` are not read in either contract; each
  one is reported on the home with its new name.

### Moving a repository to contract 2

1. In `doc.config.yaml`, replace `plataforma: "1"` with `contract: "2"` and
   translate its other keys.
2. Translate `menu.yaml`, every `_type.yaml`, the `fuente` and `actualizado`
   keys of every entity and every page header, with the table above.
3. Leave values, ids and the site's field names as they are: a site field
   called `nombre` keeps that name.
4. Rename any Spanish folder and `_tipo.yaml`.
5. Push. A missed key is reported on its file; the home's notice goes away
   when everything validates.

### Reported

| Written | Message |
| --- | --- |
| A repository on contract 1 | On the home: "Este repositorio sigue el contrato 1, con las claves en español…" |
| A contract 2 key in a contract 1 file | On that file: "`title` es una clave del contrato 2, y este repositorio sigue el contrato 1…" |
| A former Spanish folder | On the home: "El catálogo va ahora en catalog/: catalogo/ no se lee hasta que la renombres" (same for `diagramas/`, `estilos/`, `_tipo.yaml`) |
| A site field named like a contract 2 reserved one (`source`, `updated`, a header field) | Reported as reserved: rename it |

In contract 1, problems name the keys in Spanish (`campos.ip.tipo`,
`secciones.0.icono`), as the file writes them.

## Rule

Never translate a contract name, and never rename one of the site's
existing names: ids, fields and folders are cited by links, `ref`s, `page`s,
headers, menu entries and diagrams, and every one would break.
