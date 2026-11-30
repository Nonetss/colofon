## 1. Schema

- [x] 1.1 Add `kind` (text, default `'notice'`), `refers_to_id` (uuid → notice, on delete set null) and `withdrawn_at` (timestamp, nullable) to `notice` in `packages/db/src/schema/notice/notice.ts`, and the defaults to `noticeRow` in `packages/db/testing/rows.ts`
- [x] 1.2 Ask the user to generate and apply the migration

## 2. API

- [x] 2.1 Inputs: `dryRun` on `send`, `withdraw` (`id`, optional `message`), `reply` (`id`, `message`, `expiresInHours`)
- [x] 2.2 Outputs: nullable `id` and `dryRun` on `send`, `kind`, `refersTo` and `withdrawnAt` on the taken, sent and received notices, the `withdraw` and `reply` outputs
- [x] 2.3 Handler: the `dryRun` early return, the `withdrawn_at is null` filter in `take`, the referred notice in `take` and both lists, the withdrawals left out of `listSent`, and the new `withdraw` and `reply`
- [x] 2.4 Router: `withdraw` and `reply` (`protectedProcedure`, `POST`), and `listSent` moved to `protectedProcedure`
- [x] 2.5 The agent text in `text.ts`: the new framing with the guard, ids, replies and withdrawals
- [x] 2.6 Tests: handler (dry run, withdraw, reply, the API key on `listSent`, the new fields) and text

## 3. MCP

- [x] 3.1 The tools `notice_reply`, `notice_withdraw` and `notices_sent` in `tools/notices.ts`, `dryRun` text in `notify`, and the guard in the descriptions
- [x] 3.2 Register them, add the annotations, the instructions line and `MCP_TOOL_NAMES`
- [x] 3.3 `claudeCodeNoticesHook`: `SessionStart`, `UserPromptSubmit` and the `ask` rules, with the server name
- [x] 3.4 Tests: the tools, the tool counts in `http.test.ts`, `setup.test.ts`

## 4. Setup and skill

- [x] 4.1 `/llms.txt`: step 5 with the session hook and the `ask` rules, the reconnect note in «El MCP», and «Los avisos» with replies, withdrawals, `notices_sent` and `dryRun`
- [x] 4.2 `packages/api/skills/colofon/SKILL.md`: the new tools, the guard, the reconnect note
- [x] 4.3 Tests: `llm-text.test.ts`

## 5. Frontend

- [x] 5.1 The state model gains `withdrawn`, with its test
- [x] 5.2 The «Retirar» dialog on sent notices and the «Retirado» state
- [x] 5.3 The «Responder» dialog on received notices and replies, and how replies and withdrawals read on both tabs

## 6. Docs and validation

- [x] 6.1 `.agents/skills/stack/references/api/mcp.md`: the new tools and the hook entry
- [x] 6.2 `check-types`, Biome on the touched paths, `bun run test`
