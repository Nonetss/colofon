## Why

Trying notices on doc.iota.es left two gaps:

- **No way to see a real delivery alone.** Without a second account in the organization, nobody can watch how a notice actually arrives: `dryRun` only says who would get it.
- **A promise the server can't keep.** The MCP server announces `tools.listChanged: true`, but it keeps no session, so it never sends `notifications/tools/list_changed`. Clients wait for a notification that never comes, instead of knowing they must reconnect.

## What Changes

- `notify` gains `includeSelf` (false by default). It adds the sender as one more recipient, so their own hook or `notices` receives the notice. It also works when the sender is alone in the organization.
- The MCP server stops announcing `tools.listChanged`. Tools added by a deploy keep appearing on reconnect, as the guide already says.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-notices`: the sender may include themselves.
- `documentation-mcp`: no `tools.listChanged` capability.

## Impact

- `packages/api/src/v1/notice/input.ts` and `handler.ts`, with their tests.
- `packages/api/src/v1/mcp/server/server.ts`, the capabilities option, and `http.test.ts`.
- The `notify` description, the `colofon` skill and the Avisos page in `docs/`.
