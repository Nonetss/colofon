## 1. Gate

- [x] 1.1 Check that `hosted-mcp-server-tools-view` is committed and no one else is editing `packages/api/src/v1/mcp-server` or `v1/mcp`; if not, stop and tell the user. Verify with `git status -sb`.

## 2. Shared read and save

- [x] 2.1 Move the logic of `config` and `saveConfig` to `v1/mcp-server/store.ts`, taking a user id and returning the names added, changed and removed; the handler calls it. Verify that the existing handler tests pass unchanged.
- [x] 2.2 Add the `env` masking to `config.ts` (or beside it) with tests in `tests/v1/mcp-server/`: every value masked; `***` keeps the stored value of the same server and variable; `***` for a new server or variable is refused naming both; a real value replaces the stored one.

## 3. MCP tools

- [x] 3.1 Add the configuration read and save to the caller-bound executor, with the role check and the log line, and tests: a non-admin reads and writes nothing; an invalid JSON stores nothing and returns the refusal; the answer lists added, changed and removed; the log carries no `env` value or argument.
- [x] 3.2 Add `mcpConfigTool` and `mcpSaveConfigTool` to `tools/hosted.ts` with their schemas, with tests in `tests/v1/mcp/tools/hosted.test.ts` for their texts and tool errors.
- [x] 3.3 Register them in `server.ts` only for an admin with the feature on, with the annotations and the instructions line, add their names to `setup.ts` and pass the access from `apps/backend/src/routers/mcp.ts`; verify in `http.test.ts` the tool list for an admin, for another user and with the feature off.

## 4. Texts and validation

- [x] 4.1 Describe both tools in the `colofon` skill, `llms.txt`'s guide, `.agents/skills/stack/references/api/mcp.md` and `apps/site/src/content/docs/{es,en}/agents.md`, saying that an admin's key can install servers; verify the skill tests pass.
- [x] 4.2 Run `bun run check-types`, Biome, `bun run tailwind:check` and `bun run test` from the repo root, and verify that all pass (the migration snapshot's format error predates this change).
