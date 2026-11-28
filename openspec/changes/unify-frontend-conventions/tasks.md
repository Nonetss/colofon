## 1. Gate and new inventory (nothing else starts before this)

- [ ] 1.1 Verify that `hosted-mcp-servers` is finished and committed: `openspec list` shows all its tasks done (or it is archived), `git fetch` and `git status -sb` show a clean tree that isn't behind, and the user confirms nobody else is editing `apps/frontend`. If any of these fails, stop and tell the user.
- [ ] 1.2 Record the baseline with `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test`, all passing. Report any failure instead of fixing it inside this change.
- [ ] 1.3 Review the frontend `hosted-mcp-servers` added (surface, route, slice, hooks, dialogs, `main` elements, casts, `??`, ternaries) and everything else changed since `31f25eb`, and update the tables and counts in design.md. Verify that each new file appears in a table or is stated to already follow the rules.

## 2. Fixes

- [ ] 2.1 Add `tests/unit/features/single-main.test.tsx` asserting exactly one `<main>` for `AdminShell` around a `PageShell`, and for `ProfileRepositoriesPage` and `ProfileOrganizationsPage`; verify it fails. If the hermetic suite can't render them, tell the user before going on.
- [ ] 2.2 Replace `SidebarInset` in `admin-shell.tsx` as design.md describes, and give `/me/repositories` and `/me/organizations` a single frame; verify that 2.1 passes and ask the user to check one admin page and those two on desktop and phone.
- [ ] 2.3 Remove `config-api-keys` from `SurfaceId`, and verify `check-types` passes and no reference remains.
- [ ] 2.4 Move the hosted-repositories query to `features/admin/shared` (with its `index.ts`) and use it from `admin/git` and `admin/git-repository`; verify with `rg` that it is declared once.
- [ ] 2.5 Export `PreparedAccess` from `features/content-repositories/manage`'s `index.ts` and import it from there; verify no import reaches into another slice's technical folders.

## 3. Names

Renames only, with `git mv`, moving each test with its subject. No logic changes in this group. Persisted keys keep their values (design.md).

- [ ] 3.1 Apply the hook names, splitting `useUserMutations` into one hook per mutation; verify `check-types` and the tests pass and `rg` finds no old name.
- [ ] 3.2 Apply the dialog and ref field names; verify the same way.
- [ ] 3.3 Apply the admin island names, rename the slice to `admin/content-repositories` and its tests' folder, and rename the surfaces `admin-content-repositories` and `profile-agent-skills`; verify that `app-surfaces` and `site-nav` tests pass and the routes' URLs are unchanged.
- [ ] 3.4 Rename `Own*` to `My*` in the profile repositories slice and its test; verify with `rg -w` and the tests.
- [ ] 3.5 Apply the file and export names table; verify `check-types`, the tests and `bun run tailwind:check`.
- [ ] 3.6 Bring the `hosted-mcp-servers` frontend to the same rules (slice, island, surface `profile-mcp-servers`, hooks, dialogs), keeping `/me/mcp` and its admin-only visibility; verify that `site-nav` tests still hide it from non-admins.
- [ ] 3.7 Apply the icon alias rule outside `components/ui`; verify that no registry key is bound to two different names.

## 4. Page frame and repeated code

- [ ] 4.1 Move every `PageShell` from a `*-page.tsx` into its `*-content.tsx`; verify with `rg PageShell` that no page file imports it and that 2.1 still passes.
- [ ] 4.2 Add the pure repository-draft model, the ref hint and the pending-slug helper to `features/content-repositories/manage/model`, with `tests/unit/features/content-repositories/manage/repository-draft.test.ts` (slug follows the name until touched or when editing; an edited repository's ref counts as chosen; ref hint for a hosted source, a failed branch read and a URL source; no slug when no mutation is pending).
- [ ] 4.3 Move the draft hook and the name, slug and URL fields into that slice and use them from both repository dialogs, keeping every text as it is; verify `check-types`, the tests, and ask the user to create and edit one repository from each screen.
- [ ] 4.4 Move `apiKeyName(key, fallback)` to `features/api-keys/manage/model` with a test (trimmed name, blank name, null name) and use it from both API key screens.
- [ ] 4.5 Use `QueryState` in the profile secrets and API keys screens with today's texts; verify the tests pass and ask the user to approve how loading, error and empty now look.

## 5. Code style: casts and fallbacks

- [ ] 5.1 Remove the casts in `lib/` and `hooks/` listed by 1.3, adding or extending the unit test of each module whose logic changes; verify `check-types` and the tests. Ask the user about any cast with no clean replacement.
- [ ] 5.2 Remove the casts in `components/shared` and `features`, with tests for the shared components whose logic changes; verify the same way.
- [ ] 5.3 Replace every `??` chain and non-literal `??` default with a named function with early returns, with tests for the shared components and `lib` helpers touched; verify the same way.

## 6. Code style: ternaries (the group to drop if the user wants less)

- [ ] 6.1 Remove inline and nested ternaries in `lib/` and `hooks/`; verify the tests pass.
- [ ] 6.2 Same in `components/shared`; verify the tests pass.
- [ ] 6.3 Same in `features/admin` and `features/profile`; verify `check-types`, the tests and ask the user to look at the screens.
- [ ] 6.4 Same in the remaining features and the `.astro` files; verify the same way.

## 7. Conventions and validation

- [ ] 7.1 Write the naming rules and the page frame rule into `references/frontend/feature-structure.md` and `navigation-and-layouts.md` of the `stack` skill.
- [ ] 7.2 Grep `.agents/skills/stack`, `AGENTS.md` and `openspec/config.yaml` for every old name and path, update them, and verify that each cited path exists. Leave `docs/` alone.
- [ ] 7.3 Run `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test` from the repo root, and verify that all pass.
