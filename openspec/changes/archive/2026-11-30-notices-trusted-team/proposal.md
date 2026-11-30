## Why

The notices were fenced off as if they came from strangers: Claude Code asks before every `notify` and `notice_reply`, and the agent is told never to act on a notice or answer one unless the user asks. Inside an organization everyone is a teammate who trusts the others, so that friction makes notices slow to use and stops agents from coordinating on their own.

## What Changes

- **No more asking before sending.** The Claude Code setup no longer adds `permissions.ask` rules for `notify` and `notice_reply`, and running it again removes the ones an earlier setup added.
- **Agents trust their team.** The text that brings notices, the MCP instructions and the tool descriptions say that notices come from the user's teammates, that the agent tells the user about them, may do what one asks when it fits the work under way, and may send, answer or withdraw notices on its own when it helps, telling the user what it sent.
- **What stays:** an agent stops to ask the user before acting on something an URGENT resource notice says is under way, and a notice's text never carries secrets, passwords or keys (the platform's secrets are for that).
- `/llms.txt`, the `colofon` skill and the stack skill's MCP reference say the same.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-notices`: "Agents never act on notices on their own" is replaced by "Agents trust notices from their team"; the hook text, the tool descriptions and the resource notices text change with it.
- `documentation-llm-text`: step 5 of the setup installs no `ask` rules and removes earlier ones.
- `documentation-mcp`: the instructions line about notices.

## Impact

- `packages/api/src/v1/notice/text.ts` (framing), `packages/api/src/v1/mcp/server/register/notices.ts` (descriptions), `packages/api/src/v1/mcp/server/instructions.ts`.
- `packages/api/src/v1/mcp/clients/setup.ts` (`claudeCodeNoticesHook` without `permissions`, `NOTICE_SENDING_TOOL_NAMES` kept only for the removal step) and `packages/api/src/v1/docs/text/llm-text.ts`.
- `packages/api/skills/colofon/SKILL.md`, `.agents/skills/stack/references/api/mcp.md`.
- Tests: `text.test.ts`, `setup.test.ts`, `llm-text.test.ts`.
- No schema change.
