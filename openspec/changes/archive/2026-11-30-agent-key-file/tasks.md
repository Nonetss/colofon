## 1. Builders

- [x] 1.1 `keyFilePath`, `saveKeyCommand`, `mcpHeadersHelper` and `claudeCodeKeyFileCommand` in `clients/setup.ts`; `noticesHookCommand` and `claudeCodeNoticesHook` read the key file
- [x] 1.2 Tests in `setup.test.ts`

## 2. Guide and skills

- [x] 2.1 `/llms.txt`: the MCP for Claude Code through the key file, step 5's hook, rotating the key, the note on where the key is written
- [x] 2.2 `llm-text.test.ts`, the `colofon` skill, `.agents/skills/stack/references/api/mcp.md`

## 3. Validation

- [x] 3.1 `check-types`, Biome on the touched paths, `bun run test`
