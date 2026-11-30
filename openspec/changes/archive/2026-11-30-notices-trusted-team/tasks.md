## 1. API texts

- [x] 1.1 Rewrite `FRAMING` and `RESOURCE_FRAMING` in `packages/api/src/v1/notice/text.ts` (trusted team, act and answer on its own telling the user, no secrets in a notice, stop on URGENT under way) and update `packages/api/tests/v1/notice/text.test.ts`; verify with `bun run test` in `packages/api`
- [x] 1.2 Replace `ONLY_WHEN_ASKED` and the "only when the user asks" parts of the notice tool descriptions in `packages/api/src/v1/mcp/server/register/notices.ts`, and the notices line of `packages/api/src/v1/mcp/server/instructions.ts`; verify the MCP tests pass

## 2. Setup

- [x] 2.1 `claudeCodeNoticesHook` in `packages/api/src/v1/mcp/clients/setup.ts` drops `permissions`; update `setup.test.ts`
- [x] 2.2 `/llms.txt` step 5 and «Los avisos» in `packages/api/src/v1/docs/text/llm-text.ts`: no asking, remove earlier `ask` rules for this site's `notify` and `notice_reply`; update `llm-text.test.ts`

## 3. Skills

- [x] 3.1 `packages/api/skills/colofon/SKILL.md` «Notices between colleagues» and `.agents/skills/stack/references/api/mcp.md` «Notices are fenced off» say the new rule

## 4. Validation

- [x] 4.1 `bun run check-types`, Biome and `bun run test` pass
