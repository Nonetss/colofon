# The styles contract

What the platform reads from `styles/`, what each file changes, the names a
module may use and what it removes. Only the names listed here are the
contract: anything else in the platform's styles may be renamed in any
version without notice.

## The folder

- `styles/` at the repository's root is optional, and so is every file in
  it. Without it the site looks like the platform.
- It changes how **the site's own pages** look in the reader: the brand's
  colours, the font, the tables, the callouts.
- Every file is named after one of the platform's style modules. Any other
  name (`tablas.css`, `custom.css`) is reported and ignored.

## The modules

| File | What it changes |
| --- | --- |
| `theme.css` | The theme variables: colours, fonts, radius. Changing one recolours everything that uses it |
| `page.css` | The page body: headings, links, bold, inline code, heading anchors |
| `controls.css` | The page's icon-only buttons (copy, enlarge) and their bubble |
| `code.css` | Code blocks: the frame, the bar with the language and the copy button |
| `tables.css` | The catalog's tables, the pages' tables and their controls (sort, filter, resize) |
| `diagrams.css` | Diagrams and the card shown next to the pointer |
| `images.css` | The page's images and the full-screen viewer |
| `callouts.css` | Callouts (`<Callout>` and `> [!NOTE]`) and quotes |
| `sections.css` | The sections repeated on every page, such as «¿Dónde busco…?» and «Trampas y decisiones» |

## Order and where they apply

- **Order**: the modules are joined in the order of the table above. Where two
  of the site's modules set the same thing, the later one wins.
- **After the platform**: all of them come after the platform's own styles,
  so with the same selector the site wins.
- **Only the site's pages**: the styles apply on this repository's pages.
  Other repositories' pages, the «Todos» front page and the administration
  never see them.

## The theme variables (`theme.css`)

The pieces of the page are drawn with these variables, so one variable
restyles everything that uses it. Declare each one in `:root` (light theme)
and in `.dark` (dark theme).

```css
:root {
  --primary: oklch(0.55 0.2 250);
  --radius: 0.5rem;
}

.dark {
  --primary: oklch(0.7 0.15 250);
}
```

| Variable | What it colours |
| --- | --- |
| `--primary` | The accent: links, bold, the sidebar's current page, the focus ring and the primary buttons |
| `--background`, `--foreground` | The background and the text |
| `--card`, `--card-foreground` | The frames: code, tables, diagrams |
| `--muted`, `--muted-foreground` | The soft backgrounds and the secondary text |
| `--border` | Lines and borders |
| `--sidebar`, `--sidebar-foreground` | The sidebar |
| `--radius` | The corners' rounding |
| `--font-sans`, `--font-mono` | The text's font and the code's font |

## The classes of each module

To change one piece, write rules on the classes the platform puts on it.
Every selector on the page body starts at `.typeset.doc`, like the
platform's own.

| Module | Classes and variables |
| --- | --- |
| `page.css` | `.typeset.doc h2` (and the other headings), `.typeset.doc a`, `.typeset.doc strong`, `.doc-anchor` |
| `controls.css` | `.typeset.doc button[data-hint]` |
| `code.css` | `.doc-code`, `.doc-code-bar`, `.doc-code-copy` |
| `tables.css` | `.doc-table`, `.doc-table[data-table-kv]` (a key-value table), `.doc-entities`, `.doc-table-sort` |
| `diagrams.css` | `figure.doc-diagram`, and its colours (below) |
| `images.css` | `.typeset.doc img`, `img[data-zoomable]`, `.doc-lightbox` |
| `callouts.css` | `.doc-alert`, one class per type (`.doc-alert-note`, `.doc-alert-tip`, `.doc-alert-important`, `.doc-alert-warning`, `.doc-alert-caution`), and their colour `--alert` |
| `sections.css` | `.doc-section`, `.doc-section[data-kind="where"]`, `.doc-section[data-kind="pitfalls"]`, and their colour `--section` |

The diagrams' colours, set on `figure.doc-diagram`:

| Variable | What it colours |
| --- | --- |
| `--d-paper` | The diagram's background |
| `--d-ink` | Its main text and lines |
| `--d-accent` | The focal piece |
| `--d-hue-rose`, `--d-hue-blue`, `--d-hue-cyan`, `--d-hue-violet`, `--d-hue-green`, `--d-hue-indigo`, `--d-hue-fuchsia`, `--d-hue-slate`, `--d-hue-teal`, `--d-hue-lime` | The ten hues a drawn diagram's zones and boxes may take |

A piece's own variable (`--alert`, `--section`, `--d-accent`) is the way to
recolour it: the platform builds its borders and tints from it. For example,
violet note callouts:

```css
.typeset.doc .doc-alert-note {
  --alert: oklch(0.6 0.16 295);
}
```

## What the platform removes

Anyone can write a repository, so the platform cleans every file before
using it and removes:

- `@import`, and every `@` rule other than `@media`, `@supports`,
  `@container`, `@layer`, `@keyframes`, `@font-face`, `@property`, `@scope`
  and `@starting-style`.
- Every declaration that loads something from outside: an absolute `url()`
  (`https://…`, `//…`) or any other scheme. Only `data:` images and fonts and
  images under the repository's own `docs/`, written from `styles/`
  (`url(../docs/img/fondo.png)`), are kept; the platform rewrites those to the
  reader's route. Web fonts (Google Fonts and the like) cannot be loaded: use
  a `data:` font or a system font.
- The properties that ran code in old browsers (`behavior`, `-moz-binding`).
- Comments, and whatever cannot be read as CSS (only that rule or
  declaration; the rest of the file is used).

## Limits

- Each file: up to **64 KiB**. A larger one is left out.
- All of them together, once cleaned: up to **128 KiB**. From the module that
  passes the total, that one and the following ones are left out.

## What is reported

Everything removed, a file in `styles/` with another name and a file that is
too large are reported to the admins on the repository's home, with the file
and the line, like the problems of `menu.yaml`. Broken styles never stop the
pages from being published: the piece just keeps the platform's look.
