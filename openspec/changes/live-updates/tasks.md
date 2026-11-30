## 1. Live feature (API)

- [ ] 1.1 `packages/api/src/v1/live/output.ts` (`liveTopic` enum, `subscribed | changed` union, `eventIterator`) and `events.ts` (publisher on `globalThis`, `publishLiveChange`, subscribe helper, shutdown, `closeLiveEvents` registered in `v1/lifecycle.ts`)
- [ ] 1.2 `handler.ts` (`watch` for the session's user) and `router.ts` (`watch`, `sessionProcedure`, `GET`), nested as `live` in `v1/router.ts`; tests in `packages/api/tests/v1/live/handler.test.ts` (subscribed first, own channel only, ends on abort, shutdown test last) pass
- [ ] 1.3 `v1/live/audience/`: `organizationMemberIds`, `shareOrganizationIds` per kind, and `notifyLive` (never throws, logs); tests with the fake database pass

## 2. Publishing

- [ ] 2.1 Notices: `send` (not dry run), `reply`, `withdraw`, `take` publish `notices`; assertions in `tests/v1/notice/handler.test.ts`
- [ ] 2.2 SSH: server and group store functions (create, update, delete, share) and the credential handler publish `ssh` to old and new audiences; tests
- [ ] 2.3 APIs (store functions shared with the MCP) publish `apis`; secrets handler publishes `secrets`; tests
- [ ] 2.4 User repositories: `own.ts` writes and `updateSharedRepositoryPath`, and `recordSync` when status or commit changed, publish `repositories`; tests
- [ ] 2.5 Hosted MCP servers: `replaceServers`, `share` and `restart` publish `mcp-servers`; tests
- [ ] 2.6 Organizations: `myOrganization` and `organization` handlers publish `organizations` (plus the resource topics on membership changes) to members before and after and to the invitee; tests

## 3. Frontend

- [ ] 3.1 `features/app-shell/authenticated/model/live-topics.ts` (`liveTopicKeys`) with its test in `apps/frontend/tests/unit/`
- [ ] 3.2 `hooks/use-live-updates.ts` with `keepConnected`, skipping the first `subscribed`, mounted in `NavbarAuthenticated`; verified by `check-types` and Biome

## 4. Docs of the stack and validation

- [ ] 4.1 `.agents/skills/stack/references/frontend/data-fetching.md` (the live stream is in use, how a page gets it) and `references/api/layering.md` (how a feature publishes with `notifyLive`)
- [ ] 4.2 `bun run check-types`, Biome and `bun run test` pass
