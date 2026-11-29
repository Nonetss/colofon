# Frontend feature structure

- Features live under `apps/frontend/src/features/<domain>/`. Every direct child of a domain is a semantic use case (`overview`, `detail`, `sign-in`, etc.), a domain-local `shared/` slice, or the domain's `index.ts`. Never put technical `components/`, `hooks/`, `model/`, `definitions/` or `schemas/` folders beside semantic slices at the domain root.
- Inside a semantic slice, use only the technical folders it needs: `components/` for React views, `definitions/` for static typed presentation descriptors, `hooks/` for React state/effects, `model/` for framework-independent types and transformations, and optional `schemas/` for runtime validation. Do not create empty placeholder folders.
- **Group files by concern, never in one long folder.** `src/lib` and `src/hooks` hold topic subfolders (`lib/orpc/`, `lib/navigation/`, `hooks/dialog/`, `hooks/data-table/`…), and a `components/shared/<domain>` that outgrows a handful of files is split the same way (`form/dialog/`, `form/search/`, `data-display/data-table/columns/`…); a new file goes into the topic it belongs to, or a new topic folder. Only files a tool writes stay at the root: `lib/utils.ts` (`components.json`'s `utils` alias) and `hooks/use-mobile.ts` (shadcn's `sidebar`), and `components/ui/` stays flat for the shadcn CLI. Inside a slice, a technical folder that reaches about eight files gets subfolders by concern (a dialog with its fields, a sheet with its list), while the `*-page.tsx` / `*-content.tsx` pair and pieces that belong to no group stay at the folder's root (`profile/organizations/components/organization/`, `content-repositories/manage/model/access/`). Tests mirror the moved path.
- Route-level React islands are named `*-page.tsx`. Static renderer contracts use `.definition.ts` or `.definition.tsx` (the latter only when JSX is required). Folders/files use kebab-case, components PascalCase and hooks `use*`.
- **A `*-page.tsx` file contains only the page component**: the island boundary that mounts `QueryProvider` around `<XContent />`. The actual surface — queries, state, dialogs, markup and the page frame — lives next to it in `*-content.tsx` exporting `XContent` (`admin-users-page.tsx` + `admin-users-content.tsx`). Keeps the provider boundary readable and the content reusable on its own.
- **The content owns the page frame**: `PageShell`, directly or through `ResourceOverview`, never in the page. A route renders exactly one `<main>` (`tests/unit/features/single-main.test.tsx`), so a page that puts other sections beside a `ResourceOverview` wraps them all in its own `PageShell` and passes `framed={false}`.
- Each slice exposes a narrow `index.ts`. Astro routes and other domains import from the owning slice/domain public entry point; cross-slice consumers never reach into another slice's private technical folders. Files inside a slice use direct `@/features/...` internal imports and never their own barrel.
- A domain root `index.ts` exists only when something actually imports the domain (`@/features/comments`). Container domains whose slices are mounted independently (`admin`, `app-shell`, `auth`, `docs`, `profile`) have no root barrel — don't add a dead one for symmetry.
- An Astro route imports its page from the **slice** barrel (`@/features/admin/users`, `@/features/admin/content-repositories`), never from a domain barrel that re-exports several route pages. A `client:only` island hydrates from the module its page imported, so a shared barrel makes every route download every sibling page's graph. A slice may also hold Astro components rendered on the server (`features/docs/page`, `features/docs/home`), exported from its `index.ts` like `site-footer.astro`.
- When two sibling slices consume each other's APIs, the page-level `index.ts` barrels would form an import cycle. The owning slice then adds a **`public.ts`** next to `index.ts` holding the cycle-free API (types, query/search hooks, no route page); its own `index.ts` re-exports that file, and the sibling slice imports `@/features/<domain>/<slice>/public`. Use it only to break a real cycle — `index.ts` stays the default entry point.
- A slice whose barrel re-exports `.astro` components adds a `public.ts` with what a browser script or a React island may import (`features/docs/page/public.ts` with `onDocsPageLoad`, `features/docs/shared/public.ts` with the navigation and scope models), and its `index.ts` re-exports it: a client script importing the full barrel would pull server-only components in.
- A slice holds one capability. When it gathers several that don't depend on each other, split them into sibling slices by capability, each with its own `index.ts`, and let the slice that composes them import their barrels (`features/docs/page` renders the page and mounts `features/docs/tables`; `features/docs/diagrams` and `features/docs/lightbox` stand on their own).
- A domain-local `shared/` owns code used by at least two slices in that domain. Code shared by unrelated domains belongs in `components/shared`, `hooks`, `lib` or another intentional application owner. Promote a visual pattern to `components/shared` after at least three production consumers share the same intent, except for cross-cutting correctness boundaries such as accessible navigation or provider ownership; visual resemblance alone is insufficient.
- `components/ui` contains product-agnostic primitives (shadcn `base-nova` on Base UI) and imports neither `components/shared` nor `features`. `components/shared` contains reusable application patterns and never imports `features`; its domains are `brand`, `data-display`, `feedback`, `form`, `layout`, `navigation`, `resource` and `user`.
- Runtime providers live in `apps/frontend/src/providers` (`query-provider.tsx`) and are mounted at application/island/page boundaries, not hidden inside visual layout components.
- Frontend-internal imports use the `@/` absolute alias, not relative paths.
- Any React component mounted from an `.astro` file uses `client:only="react"`, never `client:load` (or other `client:*` directives) — this repo skips SSR-then-hydrate for React islands entirely.
- UI copy is Spanish; identifiers and comments are English.

## Names

One pattern per kind of thing. Follow it even when a neighbouring file is older.

| Thing | Pattern | Example |
| --- | --- | --- |
| Page of a section | slice, island, content and surface name the same thing; the section prefixes the island and the surface id | slice `admin/users`, `AdminUsersPage`, `AdminUsersContent`, surface `admin-users`; `profile/mcp-servers`, `profile-mcp-servers` |
| Query hook that lists | `use<Entities>List` | `useSecretsList`, `useGitCredentialsList` |
| Mutation hook | `use<Entity><Action>`, one hook per mutation, never an object of several | `useUserBan`, `useProfileNameUpdate` |
| Dialog | `<Entity>FormDialog` when one form creates or edits, `<Entity><Action>Dialog` otherwise; never `Modal` | `ApiKeyFormDialog`, `UserBanDialog` |
| What belongs to the signed-in user | `My` prefix, as in the API | `MyRepositoryCard`, `useMyRepositoriesList` |
| File of a component | its main export, in kebab-case | `user-avatar.tsx` exports `UserAvatar` |
| Registry icon bound to a constant | `<Key>Icon` after its registry key; prefix the group when a file needs one key from two | `getIcon("actions", "delete")` → `DeleteIcon` |

The domain of the signed-in user's pages is `profile` in code, although its URL is `/me`. "Surface" means a route with an identity (`app-surfaces.ts`), never a box style.

Renaming a component never renames what the browser has stored: column preference keys, table `idPrefix` values, cookies and storage keys keep their values.

## Before writing a component, hook or helper

Search the codebase first, and reuse or extend what exists. Look, in this order:

| Need | Where to look |
| --- | --- |
| A visual primitive (button, dialog, popover, select, sidebar, tooltip, card…) | `src/components/ui/` (one file per primitive). Missing there? Check the shadcn registry for the `base-nova` style before hand-building one; after `shadcn add`, rewrite its `cn` import to `@/lib/utils` (`typography.md`). |
| An application pattern (page hero and shell, list rows, filters, metadata grids, status tags, row action menus, copy button, popover checklist rows (`CheckboxRow`), search input, entity picker, segmented picker, number stepper, avatar…) or a shared class recipe that `.astro` files use too (`textVariants`, the block box `boxVariants`, the in-copy link `inlineLinkClass`, all in `brand/`) | `src/components/shared/<domain>/` — `brand`, `data-display`, `feedback`, `form`, `layout`, `navigation`, `resource`, `user`; `form` and `data-display` by concern (`form/{choice,copy,dialog,field,input,search}`, `data-display/{code,data-table,list,metadata,row-actions,status}`). |
| Something a feature already built | The owning domain under `src/features/<domain>/`, through its slice's `index.ts` (or `public.ts`). If a second domain needs it, promote it rather than copy it. |
| A React hook (infinite scroll, dialog/form state, oRPC mutations, debounced values, query params, clipboard, scroll…) | `src/hooks/<topic>/` (`use-*.ts`): `admin-users`, `browser`, `data-table`, `dialog`, `layout`, `mutation`, `navigation`, `scroll`, `search`, `url`. |
| A client-side helper (oRPC client and query utils, auth clients, formatting, folding text for search, toasts, navigation, theme, route identity) | `src/lib/<topic>/`: `auth`, `browser` (theme, toasts, view state), `data-table`, `format`, `icons`, `navigation` (route identity, site nav, recents), `orpc`, `query`, `search`, `server` (middleware and server-route helpers), `text`; `cn` stays in `src/lib/utils.ts`. |

`rg -il "<keyword>" apps/frontend/src/components apps/frontend/src/hooks apps/frontend/src/lib` with a few words of the need (in English and Spanish, since UI copy is Spanish) finds most candidates; read the candidate's source and one of its callers before relying on it. A new piece starts in its feature slice even when it looks reusable, and is promoted on real reuse.

A new or changed `src/lib` helper, `src/hooks` hook or `components/shared` component gets its unit test under `apps/frontend/tests/unit/` in the same change (`references/writing-unit-tests.md`).

A search box over a list already loaded in the browser is a `SearchInput` whose text lives in `?q=` (`useTextQueryParam`), filtering with `searchRows` / `matchesText` (`src/lib/search/text-search.ts`: every word, ignoring case and accents) through `useSearchRows` (`src/hooks`) where a table needs stable rows. What each resource is searched by is its slice's `model/*-search.ts`.

`features/content-repositories/manage` holds what the admin content screen (`features/admin/content-repositories`) and the profile's repositories page (`features/profile/repositories`) share: the last-sync status, the repository form's draft (`useRepositoryDraft`), its name, slug, URL and branch/ref fields, the login of a repository (`CredentialField` and `useRepositoryAccess`: a saved git credential, or a new one saved on submit) and their pure helpers. The two form dialogs stay separate: their sources, copy and submit differ.
