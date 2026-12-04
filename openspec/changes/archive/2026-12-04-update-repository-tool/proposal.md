## Why

An agent can add, sync and edit the content of its user's repositories through the MCP, but can't change a repository's settings: renaming one or moving it to another URL means going to the profile page.

## What Changes

- New MCP tool `update_repository`: changes the name, URL, ref, content folder or saved credential of one of the caller's own repositories, through the owner update procedure. The slug never changes; nothing is deleted or shared.

## Capabilities

### Modified Capabilities

- `documentation-mcp`: serves `update_repository`.
- `api-key-scopes`: the tool needs `repositories:manage`.

## Impact

- `packages/api`: `v1/mcp/` (tool, registration, annotations, permissions, instructions, tool names), `llms.txt` text and the `colofon` skill.
- `apps/site`: the agents page.
- No database migration.
