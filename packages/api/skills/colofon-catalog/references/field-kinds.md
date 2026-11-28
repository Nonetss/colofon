# Field kinds

Every field of a `_type.yaml` (and every `header` field of
`doc.config.yaml`) has a `type`, one of the kinds below. These are all the
kinds there are; anything else is rejected. How to declare a field is in
[writing-a-type.md](writing-a-type.md).

## Every kind

| Family | Kind | A value is… | Shown as | Extra key | Declaration → value |
| --- | --- | --- | --- | --- | --- |
| scalar | `text` | One non-empty line of text | The text | — | `os: { type: text }` → `os: Debian 13` |
| scalar | `number` | Any number, decimals included | The number | — | `disk_tb: { type: number }` → `disk_tb: 1.5` |
| scalar | `integer` | A whole number | The number | — | `cores: { type: integer }` → `cores: 8` |
| scalar | `boolean` | `true` or `false` | "Sí" or "No" | — | `public: { type: boolean }` → `public: true` |
| scalar | `date` | A date written `YYYY-MM-DD`, unquoted | The date | — | `released: { type: date }` → `released: 2026-10-15` |
| scalar | `url` | A full address | A link | — | `web: { type: url }` → `web: https://status.example.com` |
| scalar | `email` | An email address | A `mailto:` link | — | `owner: { type: email }` → `owner: team@example.com` |
| scalar | `ip` | An IPv4 or IPv6 address | The address | — | `ip: { type: ip }` → `ip: 10.0.0.20` |
| choice | `enum` | One of the values listed in `values` | The value | `values: [a, b]` | `kind: { type: enum, values: [api, worker] }` → `kind: worker` |
| reference | `ref` | The id of an existing entity of the type named in `to` | That entity's `title_field`, linked | `to: <type>` | `host: { type: ref, to: machines }` → `host: app-01` |
| reference | `page` | A page path under `docs/`, without `docs/` or `.mdx` | A link with the page's title | — | `page: { type: page }` → `page: services/billing` |
| composite | `list` | Several values of the field declared in `of` | Joined by commas | `of: { type: … }` | `tags: { type: list, of: { type: text } }` → `tags: [billing, public]` |
| composite | `object` | A group of named fields declared in `fields` | `name: value` pairs | `fields: { … }` | `port: { type: object, fields: { number: { type: integer } } }` → `port: { number: 443 }` |

- **`enum`**: `values` has at least one value; a value is written exactly as
  declared. Explain what each value means in the field's `description`.
- **`ref`**: `to` is the target type's folder name. A bad `to` is reported on
  the declaration and the entity must name an id that exists.
- **`page`**: `page: services` points at a section's `services/index.mdx`.
  The page must exist.
- **`list`**: `of` is a whole field declaration (`type` plus its own extra
  keys).
- **`object`**: each named field is required in every item unless declared
  `optional: true`.

## Nesting

Kinds nest: a `list` of `object`, each with another `list`, is valid.

```yaml
containers:
  type: list
  of:
    type: object
    fields:
      name: { type: text }
      ports:
        type: list
        optional: true
        of: { type: text }
        description: Publicado:interno (8080:80)
```

```yaml
containers:
  - name: api
    ports: ["8080:80"]
  - name: worker
```
