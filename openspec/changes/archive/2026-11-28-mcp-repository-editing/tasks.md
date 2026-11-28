## 1. Schema

- [x] 1.1 Add `mcpEditing` (boolean, not null, default true) to `contentRepository` and `canEdit` (boolean, not null, default true) to `contentRepositoryShare` in `packages/db/src/schema/content/`, and update the row builders in `packages/db/testing/rows.ts`; verify with `check-types`
- [x] 1.2 Stop and ask the user to generate and apply the migration (never run it); verify the user confirms it

## 2. Git write path (`packages/content`)

- [x] 2.1 Add `git/workspace.ts`: shallow clone of a branch into a temporary folder with the isolated git environment of design.md, head commit, "is this ref a branch", empty-branch case and cleanup; tests in `packages/content/tests` against local bare repositories for each, including a hook and a symlink that must have no effect
- [x] 2.2 Add the content-file rules (readable and writable paths, built from `contract/read/files.ts`); tests for every allowed folder, dot segments, `..`, absolute paths, `AGENTS.md` read-only and code outside the contract
- [x] 2.3 Add listing and reading of content files from a workspace (size and binary rules of `git/browse.ts`); tests for text, binary, too large, missing and the 2000-path cap
- [x] 2.4 Add applying changes (write, replace, delete), all or nothing, then commit with author, committer and trailer and push without force; tests for each refusal leaving the remote untouched, a moved branch, a rejected push, a forged `Edited-by:` and a name with newlines or angle brackets
- [x] 2.5 Add the before/after validation (declarations that break, new problems only) and export the module from `index.ts`; tests for a broken `doc.config.yaml`, a new broken link, an already broken repository being fixed and an empty folder

## 3. Permissions and lock (`packages/api`)

- [x] 3.1 Add `editingProblem` and the remote comparison (lock by same remote, platform git URL); tests in `packages/api/tests` for every case of the `content-mcp-editing` "Who may edit" and "Locked repositories" scenarios
- [x] 3.2 Add `setMyRepositoryEditing` (session) and `setRepositoryEditing` (admin session), and refuse with an API key the delete or source change of a locked repository in the two update and two delete procedures; handler tests for each refusal with no write recorded and the success writes
- [x] 3.3 Add `readOnlyOrganizationIds` to `shareMyRepository` and expose `mcpEditing`, each share's `canEdit` and the shared repository's `editable` in the outputs; handler tests for default write, read-only, an id not sent (`BAD_REQUEST`) and the output mapping

## 4. Editing procedures (`packages/api`)

- [x] 4.1 Add `v1/content-editing/` (`input`, `output`, `handler`, `router`) with `listSourceFiles`, `readSourceFiles` and `commitChanges`, key `contentEditing`: permission, credential and remote checks, branch-only ref, `doc.config.yaml` rule for non-owners, limits, one commit at a time per repository, sync after push and a log line without secrets; handler tests for each error code and the success result, including a failed sync after a successful push

## 5. MCP tools

- [x] 5.1 Add `mcp/tools/editing.ts` with `list_files`, `read_files` and `commit_files`, register them in `mcp/server.ts` with their annotations and instructions line, and pass the `contentEditing` client from `apps/backend/src/routers/mcp.ts`; tests for the tool list, annotations, texts and each error result

## 6. Frontend

- [x] 6.1 Repository form: “Permitir editar desde el MCP” switch and per-organization “Leer y editar” / “Solo leer” (without changing `SharingField` for its other users), with the hosted-repository warning and the new sharing hint; verify with `check-types` and tests for any shared component or `src/lib` helper added
- [x] 6.2 Repository cards and shared cards show the lock, read-only shares and whether a shared repository can be edited; verify with `check-types`
- [x] 6.3 Admin “Contenido” screen: the same switch and card state for platform repositories; verify with `check-types`
- [x] 6.4 Credential dialog and token fields say write access is needed to edit; verify with `rg -n "permiso de lectura" apps/frontend/src`

## 7. Texts for agents and the website

- [x] 7.1 Update `packages/api/skills/colofon/SKILL.md` (the three tools, commit only when asked, read before committing); verify the skills tests pass
- [x] 7.2 Update `apps/site/src/content/docs/{es,en}/agents.md`, `.agents/skills/stack/references/api/mcp.md` and `layering.md` if it lists features, including what an API key can now do and that existing shares become editable; verify every cited path exists

## 8. Validation

- [x] 8.1 Run `check-types`, Biome, `bun run tailwind:check` and `bun run test` from the repo root and verify all pass
