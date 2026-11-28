## Why

An agent connected to Colofón's MCP can read a site and sync it, but to change a page its user has to clone the repository, edit it and push by hand. The platform already holds what is needed to do it for them (the repository, the saved git login and the content validator), so an agent should be able to edit the documentation and publish it through the MCP.

## What Changes

- Three new MCP tools: list a repository's source files, read some of them, and commit a set of changes (write, replace text, delete) that is validated, pushed to the repository's branch and synced. Nothing is cloned on the user's machine.
- **Editing is on by default.** Whoever owns a repository can edit it, and so can the members of the organizations it is shared with. Platform repositories are edited only by admins.
- **Organization shares gain a permission**: “leer y editar” (default, also for the shares that already exist) or “solo leer”, chosen per repository and organization.
- **Each repository gains a lock** that turns editing through the MCP off for everyone, set by its owner (by an admin for a platform repository) from the browser only.
- The push uses the repository's stored login, and the commit carries the caller's platform name and email as author, committer and in an `Edited-by:` trailer.
- Writes are limited to the content files of the repository's content folder: nothing else of the git repository can be changed.
- With an API key, a locked repository can't be deleted or given another URL, and a repository of the same owner that points at the same git remote can't be committed to either, so an agent can't get round the lock by adding it again.
- Credential and sharing copy in the web changes: a token needs write access to edit, and a shared repository is no longer “only you edit it”.

## Capabilities

### New Capabilities

- `content-mcp-editing`: who may edit a repository through the MCP, the repository lock, the source and commit tools, what they may write, how a change is validated, attributed and published.

### Modified Capabilities

- `repository-sharing`: a share carries a permission, members may edit through the MCP, and the screens show and set it.
- `user-content-repositories`: the owner sets the lock; API-key restrictions on a locked repository.
- `content-repository-management`: the admin sets the lock of a platform repository; the same API-key restrictions.
- `documentation-mcp`: the new tools in the tool list, instructions and annotations.
- `git-credentials`: the token needs write access for editing.

## Impact

- **Database**: two new boolean columns, both defaulting to true (repository lock, share permission). The user generates the migration.
- **`packages/content`**: first git write path (temporary clone, commit, push), file reads at a commit.
- **`packages/api`**: new `contentEditing` feature, changes to `content` (sharing input, lock procedures, API-key refusals) and three MCP tools.
- **`apps/frontend`**: repository form, cards, shared cards and the admin content screen.
- **Docs for agents and the website**: the platform's `colofon` skill, `apps/site` agents pages and the `stack` MCP reference.
- **Security**: an API key gains the power to push to the user's git repositories, and members of a shared repository can push with its owner's login.
- **Unchanged**: hosted repositories' git endpoint stays unauthenticated, so “solo leer” and the lock restrict the MCP, not `git push` to a hosted repository.
