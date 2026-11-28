## Context

See proposal.md - Why. The findings were taken at commit `31f25eb`, with `hosted-mcp-servers` at 10 of 23 tasks and none of its frontend written. Baseline then: Biome clean, `astro check` 0 errors, 582 frontend tests passing.

What `hosted-mcp-servers` plans to add to the frontend (its design.md and tasks 5.x), to be checked against what it really built:

- surface `me-mcp` ("Servidores MCP", `/me/mcp`) in `lib/app-surfaces.ts`;
- `pages/me/mcp.astro` and a slice `features/mcp-servers/manage` with a JSON editor and a `DataTableView` server list;
- a new consumer of `features/profile/organizations/components/sharing-field.tsx`.

The tables below are the starting point, not the full list: task group 1 redoes the inventory.

## Goals / Non-Goals

**Goals:**
- One written rule for each kind of name, applied everywhere routes reach.
- Behaviour preserved, except the two profile screens that change their loading, error and empty states.
- Each task group leaves the repo passing `check-types`, Biome and the tests, so the work can be stopped between groups.

**Non-Goals:**
- Deleting or refactoring code no route reaches (the `stack` rule: foundation features stay unless the user says otherwise).
- Restyling `components/ui` (shadcn output), the `app-shell` chrome or the login and signup forms (`PRODUCT.md` exceptions to the visual rules). The code style rules still apply to their TypeScript outside `components/ui`.
- Renaming URLs, API procedures or anything persisted in the browser.
- An automated check that enforces the naming rules.
- The human documentation in `docs/`.

## Decisions

### Page frame: the content owns it

`*-page.tsx` mounts `QueryProvider` only. `*-content.tsx` renders `ResourceOverview` or `PageShell`. Today `feature-structure.md` allows the shell in either place, which is how `/me/repositories` and `/me/organizations` ended up with two. Alternative: the page owns it. Rejected, because `ResourceOverview` already renders `PageShell` and lives in the content.

For those two profile pages, drop the `PageShell` of the page and the `maxWidth="full"` / `padding="none"` of their `ResourceOverview`, so the single frame keeps today's width and padding.

### Admin shell: its inset stops being `<main>`

`SidebarInset` renders `<main>`, and every admin page renders another through `PageShell`. In `admin-shell.tsx`, replace `SidebarInset` with a `div` carrying the same classes and `data-slot="sidebar-inset"`. Alternatives: edit `components/ui/sidebar.tsx` (a later `shadcn add` would undo it), or give `PageShell` a "no main" option (every admin page would have to remember it).

### Hooks, dialogs and islands

| Today | New name |
| --- | --- |
| `useUserMutations()` | `useUserCreate`, `useUserPasswordSet`, `useUserBan`, `useUserUnban`, `useUserRemove`, `useUserRoleSet` |
| `useUpdateName`, `useChangePassword` | `useProfileNameUpdate`, `useProfilePasswordChange` |
| `useGitCredentials`, `useMyOrganizations`, `useReceivedInvitations`, `useHostedRepositories` | the same names plus `List` |
| `ApiKeyFormModal` | `ApiKeyFormDialog` |
| `CreateUserDialog`, `BanUserDialog` | `UserCreateDialog`, `UserBanDialog` |
| `ChangePasswordDialog` (admin), `ChangePasswordDialog` (profile) | `UserPasswordDialog`, `ProfilePasswordDialog` |
| `EditNameDialog` | `ProfileNameDialog` |
| `AddMemberDialog`, `InviteDialog` | `OrganizationMemberAddDialog`, `OrganizationInviteDialog` |
| `RefField` (admin) | `ContentRepositoryRefField` |
| `UsersPage`, `ApiKeysPage`, `GitPage`, `GitRepositoryPage` (and their `*Content`) | `Admin` prefix on component and file |
| slice `admin/content`, `ContentPage`, `ContentContent`, surface `admin-content` | `admin/content-repositories`, `AdminContentRepositoriesPage`, `AdminContentRepositoriesContent`, `admin-content-repositories` |
| surface `profile-skills` | `profile-agent-skills` |
| `Own*` / `own-*` (profile repositories) | `My*` / `my-*` |

The slice `admin/content` is renamed rather than only prefixed, because `AdminContentContent` would keep the stutter. Its URL stays `/admin/content`. Unused foundation hooks (entity icons, comments) keep their names.

### Files and exports

| Today | New name |
| --- | --- |
| `components/shared/user/avatar.tsx` | `user-avatar.tsx` |
| `features/docs/tables/components/doc-table-foot.tsx` | `doc-table-pager.tsx` |
| `SectionSidebarChrome` | `SectionSidebar` (`SECTION_SIDEBAR_ID` stays) |
| `features/admin/shell/components/app-sidebar.tsx`, `AppSidebar` | `admin-sidebar.tsx`, `AdminSidebar` |
| `features/profile/organizations/definitions/role-options.ts` | `role-options.definition.ts` |
| `components/shared/brand/surface.ts`, `surfaceVariants` | `box.ts`, `boxVariants` |

"surface" keeps one meaning: a route with an identity (`app-surfaces.ts`, `SurfaceCard`).

### `profile` stays the domain name

The URL is `/me`, but the domain, slices and surfaces say `profile`, and the UI says "Mi perfil". Renaming the domain to `me` would touch every profile file for no gain. So the MCP section follows it: slice `features/profile/mcp-servers`, island `ProfileMcpServersPage`, surface `profile-mcp-servers`, route unchanged. It moves out of `features/mcp-servers/manage` only if the profile is still its one consumer.

### Icon aliases

`const <Key>Icon = getIcon(group, key)`: `("actions", "delete")` is `DeleteIcon` everywhere, replacing `Trash` and `Trash2`. When one file needs the same key from two groups, prefix the group. `components/ui` is left alone.

### Repeated code

- `features/content-repositories/manage` gains what both repository dialogs repeat: the draft state (name, slug and its "touched" flag, ref and its "chosen" flag, content folder) as a hook over a pure model, the name, slug and URL fields, the ref hint, the pending-slug helper and the debounce constant. **The two dialogs stay separate**: their sources, copy, sharing and submit differ, and a single component with flags for all of it would be harder to read than two. Copy that differs is passed as props.
- Admin hosted repositories used by `admin/git` and `admin/git-repository` move to `features/admin/shared`.
- `apiKeyName(key, fallback)` moves to `features/api-keys/manage/model`; each screen keeps its own fallback and expiry text, which differ on purpose.
- Profile secrets and API keys replace their hand-written notices with `QueryState`, keeping the texts.

### Code style

Found by parsing the files that routes reach, outside `components/ui` and without `.astro`: 27 casts in 13 files, 24 disallowed `??` in 13 files, 167 ternaries inside expressions or nested in 68 files. A ternary counts when it is not the whole value of a declaration or assignment. Casts and `??` go first. The ternaries are the last group, split by area, so they can be left out without leaving the rest half done. Where a cast has no clean replacement, ask the user, as `code-style.md` says.

### Persisted keys stay

Column preference keys (`admin-users`, `admin-api-keys`, `profile-organizations`), table `idPrefix` values, cookies and storage keys keep their values even when the component around them is renamed.

## Risks / Trade-offs

- [`hosted-mcp-servers` builds something different from its plan] → Task group 1 redoes the inventory and updates the tables above before any rename.
- [Another change is edited in parallel and conflicts with the renames] → Start only with a clean tree and nobody else on `apps/frontend`.
- [Renames leave a stale path in the skill references] → The last group greps every old name and checks that each cited path exists.
- [Feature components have no unit tests, so a rewritten ternary can change what renders] → Keep the rewrite mechanical, one area per task, and ask the user to look at the affected screens.
- [The size of the diff makes review hard] → One group at a time; renames apart from logic changes, so each can be its own commit when the user asks.

## Migration Plan

No data or deployment step. Rollback is reverting the commits.
