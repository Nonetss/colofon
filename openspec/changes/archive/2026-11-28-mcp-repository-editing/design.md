## Context

The backend only ever fetches: `packages/content/src/git/source.ts` keeps one clone per repository and force-checks-out `ref` on each sync, and `git/browse.ts` reads bare repositories. The MCP tools call the API's procedures as the caller (`packages/api/src/v1/mcp`). Saved git credentials are put into the URL only when git runs (`withSavedAccess`). Several owner procedures accept an API key (`updateMyRepository`, `deleteMyRepository`, `createMyRepository`); sharing is session-only. See proposal.md - Why.

## Goals / Non-Goals

**Goals:**

- Edit and publish content with no checkout on the user's side and no state between MCP calls.
- One permission rule, applied by the API procedures, not by the MCP layer.
- An agent holding a key can't widen its own permissions.

**Non-Goals:**

- A web editor.
- Binary files (images), branch creation, pull requests, merge or conflict resolution, history rewriting.
- Editing files outside the content contract.
- Authenticating the hosted repositories' git endpoint.
- A usage log table: the git history and the backend log are the record.

## Decisions

### A temporary clone per call, not the served clone

`commit` clones the branch (`--depth 1`) into a temporary folder, applies the changes, validates, commits, pushes and removes the folder. `list_files` and `read_files` clone the same way and read from it.

- *Alternative — write in the served clone*: a concurrent sync does `checkout --force` and `clean`, and a failed push would leave the site serving unpublished content.
- *Alternative — keep a persistent working clone per repository*: needs locking and cleanup for little gain on documentation-sized repositories.

Reading from a fresh clone also keeps the read tools truly read-only and never stale. The new code lives in `packages/content/src/git/workspace.ts`, next to the other git runners.

git runs isolated from machine configuration (`GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`, `core.hooksPath=/dev/null`, `GIT_TERMINAL_PROMPT=0`), with `core.symlinks=false` so a symlink in the repository can't make a write leave the folder, `GIT_ALLOW_PROTOCOL=https` and the remote check for a user's external repository, and errors passed through `redactCredentials`. A hosted repository is cloned from and pushed to its bare folder on disk.

### Optimistic concurrency on the branch head

`list_files` and `read_files` return the head commit; `commit` requires it as `base` and refuses if the branch has moved, or if the push is rejected. Never `--force`. A branch with no commits takes no `base`.

- *Alternative — refuse only when a changed file differs*: needs history in the shallow clone and a second comparison; revisit if re-reading becomes a nuisance.

### Writes are limited to the content contract

Under the content folder: `doc.config.yaml`, `menu.yaml`, `questions.md` and anything below `docs/`, `catalog/`, `diagrams/`, `styles/` and `skills/`, with no segment starting with a dot. `AGENTS.md` and `CLAUDE.md` at the content root can be read, not written. The names come from `contract/read/files.ts`.

“Edit the repository” would otherwise let a shared member push code or CI workflows with the owner's token. Because a member may change the content folder of a shared repository, a commit by someone who is not the owner (or an admin, on a platform repository) also requires `doc.config.yaml` to exist already in that folder on the branch.

### One permission function in the API

`editingProblem(user, repository)` returns why the caller can't edit, or nothing:

1. `mcpEditing` false, or another repository of the same owner (or a platform one) with the same remote has it false → locked.
2. Platform repository → admins only.
3. Owner → allowed.
4. Otherwise a share with `canEdit` true on an organization where both the caller and the owner are members (any such share wins).

A caller who can't read the repository gets `NOT_FOUND` as everywhere else; one who can read but not edit gets `FORBIDDEN` with the reason.

Remotes are compared by host, port and path, lower-cased, without credentials, trailing slash or `.git`. An external repository whose URL points at the platform's own `/git/` path is never writable: the push would go through the unauthenticated endpoint with no permission check on the hosted repository.

### Permissions are changed from the browser only

New session procedures: `setMyRepositoryEditing` (owner) and `setRepositoryEditing` (admin session). The lock is not a field of `updateMyRepository`, which accepts API keys. `shareMyRepository` (already session-only) takes an extra `readOnlyOrganizationIds`, a subset of `organizationIds`, empty by default, so the current shape stays valid. `updateMyRepository`, `updateRepository` and the two deletes refuse, for an API key, deleting a locked repository or changing its source.

### Validation: block what breaks the site, report the rest

The temporary clone runs `loadContent`, `readCatalog` and `readSite` before and after applying the changes. If the declarations were valid (or the folder was empty) and no longer are, the commit is refused with the problems. Page, entity and diagram problems that are new are returned with the successful result. A repository already broken can still be fixed one commit at a time.

### Attribution

Author and committer are the caller's name and email. The platform appends `Edited-by: Name <email>`, after removing any `Edited-by:` line the message already had, so it can't be forged through the tool. Newlines and angle brackets are stripped from the name.

- *Alternative — a platform committer identity*: git servers that require a known committer email would reject it, and the user asked for the person's identity.

### Placement

A new feature folder `packages/api/src/v1/content-editing/` (`listSourceFiles`, `readSourceFiles` as protected `GET`, `commitChanges` as protected `POST`), key `contentEditing`, since `content/handler.ts` is already large. The MCP tools go in `mcp/tools/editing.ts`. After a push the handler awaits `reader.sync` so the answer reflects what the site serves.

### Limits

At most 50 changes and 20 read paths per call, 512 KiB per file (`MAX_FILE_BYTES`), text only, 2000 listed paths, git timeouts as the existing runners use. One commit at a time per repository, serialized in process.

## Risks / Trade-offs

- [A page's text tricks an agent into committing] → content-only paths, per-repository lock, “solo leer” shares, every commit attributed and revertible, tool annotated destructive.
- [A member publishes a served skill or style that harms readers' agents] → same mitigations; the owner chooses “solo leer” for organizations they don't trust with it.
- [Default-on editing gives existing shared organizations write access at deploy time] → accepted by the user; the release notes must say it.
- [The same remote reached through a different host alias escapes the lock] → documented limit; revoking the token's write access is the hard stop.
- [Hosted repositories accept anyone's `git push`] → out of scope, stated in the UI copy of the lock and the permission for hosted repositories.
- [A token with read access only] → the push fails with git's error and a hint to give the token write access.
- [Large monorepos make each call slow] → shallow clone and timeout; partial or sparse clone later if needed.

## Migration Plan

1. Add the two columns to the schema; the user generates and applies the migration. Both default to `true`, so existing rows are editable.
2. Deploy backend and frontend together.
3. Owners lower to “solo leer” or lock what should not be writable; give saved tokens write access.

Rollback: deploy the previous version; the extra columns are ignored.
