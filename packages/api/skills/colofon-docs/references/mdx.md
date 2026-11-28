# MDX without code

The platform parses each page as MDX (GitHub Markdown plus MDX syntax) but
**never runs it**: ESM, expressions and JSX are only recognised so they can be
reported with their line. What it can't read it reports and renders the
rest: a broken page never takes the others down. This file is the contract
for the body of a page; links and images are in `links.md`.

## What a page may hold

- **GitHub Markdown:** tables, task lists, strikethrough, autolinks,
  footnotes.
- **Headings from `##`.** `##` and `###` build the "En esta página" index;
  `##` to `####` get anchors.
- **Code blocks**, which keep their language and get a copy button.
- **Tables**, which the reader makes interactive (below).
- **Alerts:** a quote starting with `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`,
  `[!WARNING]` or `[!CAUTION]`:

  ```mdx
  > [!WARNING]
  > Esto reinicia el servicio.
  ```

- **Comments:** `{/* … */}` is dropped without a problem.
- **The three components**, each in a block of its own (`components.md`).

## Tables in the reader

A Markdown table is not static on the site:

| Rows | What the reader adds |
| --- | --- |
| Any | Sorting by any column, each by what it holds (IPs, dates, sizes, versions, numbers or text) |
| 2 or more | A filter box that also takes `columna:valor`, a filter per column, a columns menu, "Copiar en Markdown", CSV and a link to the view |
| More than 50 | Pages |

A table whose **first header cell is empty** is a key/value table and stays
as written. Use it for the properties of one thing; use a normal table for
a list of things.

## What MDX reads as code

MDX treats `<` followed by a letter as the start of JSX, and `{` as the start
of an expression, **anywhere in prose**, including inside a table cell or a
list item. Pages that mention components, paths with placeholders, YAML
or shell snippets (`<Diagram>`, `catalog/<type>`, `{ path: … }`,
`docker compose -f <file>`) hit it constantly, so:

| Written in prose | What happens | Write instead |
| --- | --- | --- |
| `Usa <Diagram> para…` (bare) | Read as a component inside a paragraph: reported, or the parse fails | `` Usa `<Diagram>` para… `` |
| `catalog/<type>/` (bare) | `<type>` read as an unknown component | `` `catalog/<type>/` `` |
| `{ path: catalog }` (bare) | Read as an expression: reported and dropped | `` `{ path: catalog }` `` |
| `a < b` | Usually fine (space after `<`), but don't rely on it | `` `a < b` `` or "menor que" |

**Rule:** anything with `<` or `{` goes inside backticks or a code block,
always. Inside backticks and fences MDX reads nothing.

## Fences

- Examples of pages, components and files go in fenced blocks with their
  language: ` ```mdx `, ` ```yaml `, ` ```json `.
- **Never the language `diagram`:** the platform reports it ("Los diagramas
  van en diagrams/<id>.json y se muestran con `<Diagram id="…" />`") and
  shows a notice instead. A diagram is a file in `diagrams/`.
- To show a component *and* have it render, write it once fenced and once
  unfenced below.
- To show a fence inside a fence, use a longer outer fence (four backticks).

## Headings

- **No `#` in the body:** the title is `title`. Reported: "Un título de nivel
  1 (#) no va en el cuerpo: el título de la ficha va en su cabecera".
- **No emoji in `##` headings:** the anchor is built from the text by GitHub's
  slug rules, which drop the emoji and leave a stray hyphen, so links to it
  break.
- Short noun phrases ("Las claves", "Qué se reporta"); a heading is a link
  target, so renaming one breaks `#anchor` links to it.

## What the platform reports

| Written | Message (as shown) | What still renders |
| --- | --- | --- |
| `import …` / `export …` | "Las fichas no admiten `import`: solo Markdown y los componentes de la plataforma" | The rest of the page |
| An expression `{…}` | "Las fichas no admiten expresiones entre llaves {…}; para un comentario, {/* … */}" | The text around it |
| An unknown component | "El componente <X> no existe en la plataforma" | A notice naming it |
| A platform component inside a paragraph | "El componente <X> va en su propio bloque, con una línea en blanco antes y después" | — |
| A JSX fragment `<>…</>` | "Las fichas no admiten fragmentos JSX (<>…</>)" | — |
| A ```` ```diagram ```` fence | The diagram-file message above | A notice |
| A page that can't be parsed | "La ficha no se puede leer: …", with the parser's line | Only its header |

Every problem names the file and the line. Admins see them above the page;
other readers only see the page.

## Before finishing

Search the page for a bare `<` or `{` outside backticks and fences; there
must be none except the components themselves.
