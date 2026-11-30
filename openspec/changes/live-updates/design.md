## Context

- `v1/cron/events.ts` is the pattern: one `MemoryPublisher` on `globalThis`, publish functions, a shutdown `AbortController` closed from `v1/lifecycle.ts`, `async function*` handlers that subscribe before yielding `subscribed`. `lib/orpc/event-stream.ts` (`keepConnected`) is the client side, tested and unused.
- Every island of a page shares one `QueryClient` (`getQueryClient()` is a browser singleton). `NavbarAuthenticated` is mounted on every signed-in page of `Layout.astro`, inside a `QueryProvider`, with `transition:persist`, so it survives `ClientRouter` navigations.
- Writes reach other users through the browser handlers and, for SSH and APIs, through the MCP executors, which share the store functions (`insertServer`/`updateServer`/`deleteServer`, `insertGroup`/…, `createApi`/`updateApi`/`deleteApi`, `replaceServers`) but not the handlers. Notices from the MCP and `/mcp/notices` go through `v1.notice.*`, so the handler covers all paths. Repository syncs all pass through `repositoryStore.recordSync`.
- Shares are rows in `*_share` tables keyed by `organization_id`; deletes cascade them and `share` replaces the set.

## Goals / Non-Goals

**Goals:** one connection per page; every path that writes (browser, MCP, hook, cron sync) publishes; a lost access is pushed too.

**Non-Goals:**
- The admin pages (`Admin.astro`, `/admin/*`) and the platform repositories: they don't show the shared resources of `/me` and are edited by one admin.
- Carrying data in events or patching the cache: every event is an invalidation.
- More than one backend instance (the publisher is in memory, like cron's).

## Decisions

- **One stream per user with topics, not one stream per feature.** A page shows several features (the navbar search reads repositories, `/me/ssh` reads three lists) and the browser limits HTTP/1.1 connections per origin; one `v1.live.watch` per page is one connection. Topic-scoped streams per feature were rejected for that reason.
- **Feature `v1/live/`**: `events.ts` (`MemoryPublisher<{ [k: `user:${string}`]: { topics: LiveTopic[] } }>`, `publishLiveChange(userIds, topics)`, subscribe helper with `maxBufferedEvents: Infinity`, shutdown, `closeLiveEvents` in `lifecycle.ts`), `output.ts` (the `subscribed | changed` union and `eventIterator`), `handler.ts` (`watch`), `router.ts` (`watch`: `sessionProcedure`, `GET`). `LiveTopic` is a `z.enum` in `output.ts` shared with the frontend through the contract types.
- **Audience in `v1/live/audience/`**: `organizationMemberIds(orgIds)` (one query on `member`), and per kind `shareOrganizationIds(kind, resourceId)` over its `*_share` table. Callers read the organizations **before** a delete or a share and **after** a create, update or share, union them, add the owner, and publish. Over-notifying (a member whose share isn't visible because the owner left) only costs a refetch, so the owner-membership condition of `resourceAudience` isn't repeated.
- **`notifyLive(...)` never throws**: it runs the audience query and the publish after the write, catches and logs. Called with `void` after the transaction so the write's latency doesn't include it. Handlers and the shared store functions call it; routers never do.
- **Where each kind publishes:**
  - SSH servers, groups and APIs in the store functions both the handler and the MCP executor use; SSH credentials, secrets, user repositories and hosted MCP servers in their handlers (`replaceServers` for MCP servers, shared with `mcp_save_config`).
  - Repository syncs in `recordSync`, only when the status or the commit changed and the repository has an owner.
  - Notices in `noticeHandler.send`/`reply`/`withdraw`/`take`, from the ids those methods already compute.
  - Organizations in `myOrganizationHandler` and `organizationHandler`: members read before the write for `delete`, `leave` and `removeMember`; invitee by email for invitations.
- **Frontend**: `features/app-shell/authenticated/hooks/use-live-updates.ts`, called by `NavbarAuthenticated`. It runs `keepConnected` over `client.v1.live.watch()` in an effect with an `AbortController`, skips the first `subscribed`, and on events invalidates the keys from `liveTopicKeys(topic)` in `model/live-topics.ts` (oRPC `.key()` prefixes: `notice`, `sshServer`/`sshGroup`/`sshCredential`, `openApi`, `secret`, `content.listMyRepositories`/`listSharedRepositories`/`listSharedContentFolders`/`listMyContentFolders`/`listMyBranches` plus `docs`, `mcpServer`, `myOrganization`). Invalidation only refetches active reads, so a page refetches what it shows.

## Risks / Trade-offs

- [A periodic sync of many repositories publishes often] → only when status or commit changed, and only to the owner and the shares' members.
- [A flood of events while many writes happen] → each is one invalidation; TanStack Query dedupes in-flight refetches of the same key.
- [Several tabs each hold a connection] → one per tab, kept alive by the existing SSE keep-alive (5 s); acceptable for a team-sized site.
- [`bun --hot` reload leaves publishers split] → state on `globalThis`, as cron does.

## Migration Plan

No schema change. Deploy as usual; open pages pick up the stream after a reload.
