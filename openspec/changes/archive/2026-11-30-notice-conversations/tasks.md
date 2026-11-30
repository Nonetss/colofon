## 1. API

- [x] 1.1 Add `notice/conversations/threads.ts`, grouping the caller's light rows into conversations (first message by walking `refersToId`, latest activity, newest first, keyset page), with its tests in `packages/api/tests/v1/notice/conversations/threads.test.ts` passing
- [x] 1.2 Add `listConversations` to `notice/input.ts` and `notice/output.ts` (a page; conversations with their place and messages, each with `mine`, sender, timing, `refersTo`, `withdrawnAt`, `recipients` or `takenAt`), verified by `check-types`
- [x] 1.3 Add `notice/conversations/handler.ts` (two light selects, then the page's rows and recipients) and wire `listConversations` as a `sessionProcedure` `GET` in `notice/router.ts`; tests in `packages/api/tests/v1/notice/conversations/handler.test.ts` cover the grouping, the page, the mapping and `FORBIDDEN` for an API key, passing

## 2. Frontend

- [x] 2.1 Add the conversations query hook and types, and the model helpers (conversation title, reply target, message side) with their tests in `apps/frontend/tests/unit/features/profile/notices/`, passing
- [x] 2.2 Replace the two tabs with the master-detail chat (conversation list, open conversation with bubbles, delivery under own messages, withdrawal lines, reply box, «Retirar» dialog) and remove the components the tabs used, verified by `check-types`, Biome and `tailwind:check`

## 3. Wrap-up

- [x] 3.1 Update `.agents/skills/stack/references/api/mcp.md` or the frontend references only if they describe the notices page or procedures, and run `bun run test`, `check-types` and Biome at the root with everything passing
