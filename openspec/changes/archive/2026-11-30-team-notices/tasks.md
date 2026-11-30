## 1. Schema (needs the user)

- [x] 1.1 With the user's explicit go-ahead, add `packages/db/src/schema/notice/{notice.ts,index.ts}` with `notice` and `notice_recipient` as design.md describes (cascades and the four indexes listed there) and export it from `packages/db/src/schema/index.ts`; verify `bun run check-types` passes
- [x] 1.2 Stop and ask the user to generate and apply the migration (never run `db:generate`/`db:push`/`db:migrate`); verify the user confirms it is applied

## 2. `v1.notice` feature

- [x] 2.1 Add `packages/api/src/v1/notice/input.ts` and `output.ts`: `send` (`message` 1–2000 trimmed, optional `organization` slug, optional `to` list, optional `expiresInHours` 1–168 default 24) and its answer (id, expiry, organization, recipient names); `take`'s answer (notices with sender name, organization slug and name, `wholeOrganization`, `createdAt`, `message`); verify types check
- [x] 2.2 Add `handler.ts` `send`: resolve the organization among the caller's memberships (NOT_FOUND / BAD_REQUEST with slugs), match `to` by email then name case-insensitively (BAD_REQUEST naming unmatched or ambiguous entries and listing members), drop the sender, refuse an empty recipient set, insert the notice and its recipients; Spanish user-facing messages
- [x] 2.3 Add `handler.ts` `take`: the single conditional `UPDATE … RETURNING` of design.md (not taken, not expired, recipient and sender still members), then read the taken notices' details ordered by `created_at`
- [x] 2.4 Add `handler.ts` `listSent` and `listReceived` (last 30 days, newest first, keyset-paginated with the shared helpers; `listSent` with each notice's recipients and `takenAt`) and `purge` (notices with `created_at` older than 30 days; recipients cascade), with the 30 days as one constant of the feature
- [x] 2.5 Add `router.ts` (`send` and `take` as `protectedProcedure` `POST`, `send` with `successStatus: 201`; `listSent` and `listReceived` as `sessionProcedure` `GET`; `purge` as `cronProcedure` with `cronMeta({ schedule: "15 4 * * *", name: "Purgar avisos antiguos" })`) and key it as `notice` in `packages/api/src/v1/router.ts`; verify `/api/v1/notice/*` types check
- [x] 2.6 Add `packages/api/src/v1/notice/text.ts`, the agent text of design.md (English framing line, one item per notice, UTC time, message untouched), and export it through `@nonete/api/server`
- [x] 2.7 Write `packages/api/tests/v1/notice/handler.test.ts` with the fake database: send to the whole organization (sender excluded, 24 h expiry), to named members by email and by name, each refusal (no organization, unknown slug, several organizations without slug, unmatched and ambiguous recipient with the member list, only the sender) recording no write; take returns and marks only the caller's untaken, unexpired notices, skips one after the recipient or sender left, leaves other recipients' rows untouched, and a second take returns nothing; `listSent` returns recipients with their `takenAt`, `listReceived` returns the caller's notices without marking them taken (a take afterwards still returns them), both leave out notices older than 30 days and page newest first; purge deletes only notices older than 30 days and keeps newer expired ones; verify they fail before the handler exists and pass after
- [x] 2.8 Write `packages/api/tests/v1/notice/text.test.ts`: whole-organization vs named wording, UTC formatting, message kept verbatim, framing line present

## 3. MCP tools and the hook endpoint

- [x] 3.1 Add `packages/api/src/v1/mcp/tools/notices.ts` (`notifyTool`, `noticesTool`, their inputs and `notices`' output schema) calling `v1.notice.send` / `v1.notice.take` through a `NoticeClient` the scope gets; `ORPCError`s become tool errors with their message
- [x] 3.2 Add `server/register/notices.ts`, call it from `server/server.ts` for every user, add the annotations (not read-only, not destructive, not idempotent, closed-world) and the instructions line; add `notify` and `notices` to `MCP_TOOL_NAMES` in `clients/setup.ts`; pass `client.v1.notice` from `apps/backend/src/routers/mcp.ts`
- [x] 3.3 Write `packages/api/tests/v1/mcp/tools/notices.test.ts` with a fake `NoticeClient`: `notify`'s success text, each refusal as a tool error carrying the member or organization list, `notices`' text and structured content, the "none" line, and the inputs passed to the procedures; update the tool lists in `http.test.ts` and verify they pass
- [x] 3.4 Add the `/mcp/notices` route in `apps/backend/src/routers/` (Origin check, 401 Spanish text, caller's router client, `v1.notice.take`, 204 empty or 200 `text/plain` with `text.ts`'s text) and mount it in `apps/backend/src/index.ts`; add `/mcp/notices` to the `@backend` matcher in `apps/gateway/routes.caddy`; verify types check

## 4. Self-installation

- [x] 4.1 Add `claudeCodeNoticesHook(origin)` to `packages/api/src/v1/mcp/clients/setup.ts` (the `settings.json` entry of design.md with a key placeholder) and a test of its output in the existing setup tests
- [x] 4.2 Add step 5 to the «Configurar tu agente» procedure in `agentGuide` (`packages/api/src/v1/docs/text/llm-text.ts`): ask, merge into `~/.claude/settings.json` keeping other hooks, replace an earlier hook of the same site, using `claudeCodeNoticesHook`; update the `/llms.txt` tests to assert `/mcp/notices` and the hook entry appear
- [x] 4.3 Explain `notify`, `notices` and the hook in `packages/api/skills/colofon/SKILL.md`; verify `tests/v1/skills/platform.test.ts` passes

## 5. `/me/avisos` page

- [x] 5.1 Add the `profile-notices` surface (`/me/avisos`, «Avisos», Spanish description, not `adminOnly`) to `apps/frontend/src/lib/navigation/app-surfaces.ts`, the `notice` entity icon (Lucide `Megaphone`) to `src/lib/icons/registry.ts`, and `src/pages/me/avisos.astro` mounting `ProfileNoticesPage` with `client:only="react"` like `me/secrets.astro`; verify the profile sidebar lists it
- [x] 5.2 Add the `features/profile/notices` slice: `index.ts`, `components/profile-notices-page.tsx` (provider boundary only), `profile-notices-content.tsx` (`Tabs` «Enviados» / «Recibidos»), a sent-notice card (message, organization or «Toda la organización», sent time, expiry or «Caducado», recipients with «Recibido» and time or «Pendiente»), a received-notice card (sender, organization, message, sent time, state), the empty states linking to `/me/skills`, and `hooks/` with `useInfiniteQuery` over `orpc.v1.notice.listSent` / `listReceived`; text with `Text` roles, layout with container queries; reuse `components/ui` (`card`, `tabs`, `empty`) and existing shared pieces before adding any
- [x] 5.3 Add `features/profile/notices/model/notice-state.ts` (a received notice's state from `takenAt`, `expiresAt` and now: `received` / `pending` / `missed`, with their Spanish labels) and its test `apps/frontend/tests/unit/features/profile/notices/notice-state.test.ts` (each state and the boundary at `expiresAt`); verify it fails before the module exists and passes after

## 6. Conventions and validation

- [x] 6.1 Update `.agents/skills/stack/references/api/mcp.md` (the notices tools and `/mcp/notices` in "Where it lives", the tool list, the endpoint) and the stack skill's mental-model route list in `SKILL.md` to include `/mcp/notices`; add the `/me/avisos` surface wherever the frontend references list the profile surfaces
- [x] 6.2 Run `bun run check-types`, Biome (`bun run check`) and `bun run test` from the repo root and verify all pass
