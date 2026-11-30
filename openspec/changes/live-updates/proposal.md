## Why

The `/me` pages only show what changed when the user changes it or reloads. A notice sent from another tab or by an agent doesn't appear on `/me/avisos`, and a colleague who opens `/me/ssh` doesn't see the group someone has just shared with their organization. The backend already has an in-memory oRPC publisher for the cron streams, so the same mechanism can push those changes to every open page of everyone affected.

## What Changes

- **One live stream per signed-in user.** A new procedure opens an event stream for the caller. It sends `subscribed` once listening, then a `changed` event naming the topics that changed for that user: notices, SSH, APIs, secrets, repositories, hosted MCP servers, organizations. Events carry no data and aren't replayed: the page refetches what it shows.
- **The backend publishes to everyone affected**, from the same handlers the browser and the documentation MCP use:
  - **Notices:** a send, a reply or a withdrawal reaches the recipients and the sender; taking notices (hook or `notices`) reaches the recipient, and the sender, who sees who has received it.
  - **Shared resources** (SSH servers, groups and credentials, APIs, secrets, repositories, hosted MCP servers): a create, change, delete or share change reaches the owner and the members of every organization it is shared with, before and after the change, so a colleague who loses access stops seeing it too.
  - **Organizations:** invitations, accepting or rejecting one, members leaving, being removed or changing role, renaming or deleting the organization reach every member involved, and their shared resources' topics, since what they can use changes with membership.
- **The frontend follows the stream once per page.** Every signed-in page opens it, reconnects with backoff, and on each event invalidates the reads of the topics it names, so the open page refreshes in place. On `subscribed` it invalidates every topic, since events aren't replayed after a reconnection.

## Capabilities

### New Capabilities

- `live-updates`: the per-user change stream, who receives which topic when, and how open pages refresh from it.

### Modified Capabilities

- `frontend-data-fetching`: data that changes on the server while a page is open is pushed by the live stream; the pages that show notices and shared resources refresh from it.

## Impact

- `packages/api/src/v1/`: a new feature for the stream (its `events.ts`, procedure and closer in `lifecycle.ts`), and publish calls in the `notice`, `ssh-server`, `ssh-group`, `ssh-credential`, `openapi`, `secret`, `content`, `mcp-server`, `my-organization` and `organization` handlers, with their tests.
- `apps/frontend/src/`: one hook mounted on signed-in pages that follows the stream with `keepConnected` and maps topics to the oRPC key prefixes of each `/me` slice.
- `apps/gateway`: the stream goes through `/rpc/*`, already routed to the backend; SSE keep-alive is already configured.
- No schema change, no migration. In memory, so it assumes one backend instance, like the cron streams.
- `.agents/skills/stack/references/frontend/data-fetching.md` and `references/api/layering.md`: the stream now in use and how a feature publishes to it.
