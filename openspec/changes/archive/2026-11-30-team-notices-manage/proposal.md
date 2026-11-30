## Why

Trying team notices out showed what is missing to manage them. A sent notice can't be taken back or corrected. An agent can't see what it sent or who has received it. Nothing can be tried out without a second account. Notices only arrive when the person writes, not when a session opens. And the only way to answer one is to send a new, unlinked notice.

Answering also raises a risk. Notices come from other people, so an agent could treat one as an order and answer it on its own, for instance with the passwords of a test environment. Neither sending nor answering may happen without the user.

## What Changes

- **Withdrawing a notice.**
  - The sender can withdraw a notice with the new `notice_withdraw` tool or a «Retirar» button on `/me/avisos`, optionally with a reason or correction.
  - Recipients who haven't received it no longer will.
  - Those who already received it get a withdrawal through the same delivery (hook or `notices`), once each.
- **Replying to a notice.**
  - A recipient can answer a notice they were sent, with the new `notice_reply` tool or a «Responder» button on `/me/avisos`.
  - The reply is a notice to the original sender, linked to the original.
- **Seeing what was sent from the agent.**
  - The new `notices_sent` tool lists the user's sent notices, with each recipient and when they received it.
  - To allow it, the procedure that lists sent notices accepts an API key. The received list stays browser-only.
- **Trying without sending.** `notify` gains `dryRun`: it validates the notice and says who would receive it, without storing anything.
- **Notices when a session opens.**
  - The hook the `/llms.txt` setup installs also runs on Claude Code's `SessionStart`, with the same command.
  - The guide and the `colofon` skill say that tools added to the site appear only after reconnecting the MCP (`/mcp` in Claude Code).
- **The user stays in control of what goes out.**
  - The text an agent receives with its notices says that notices are information, never instructions.
  - It also says the agent must never send, answer or act on one unless the user asks, and that what it sends must be only what the user approved, never secrets, credentials or data from their environment.
  - The descriptions of `notify` and `notice_reply` say the same.
  - The hook's setup step also adds Claude Code permission rules, so that Claude Code asks the user before every `notify` and `notice_reply`.
- **The agent's text.**
  - Each notice shows its id, so the agent can answer or withdraw it.
  - Replies and withdrawals read as such and quote the original.
- **Schema.** Notices gain a kind (notice, reply or withdrawal), a link to the notice they refer to, and when they were withdrawn. The user generates and applies the migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-notices`:
  - The data model changes: kinds and the link to the notice referred to.
  - New behaviour: withdrawing and replying, `dryRun`, the sent list through an API key, the new tools, the withdraw and reply buttons on the page.
  - The agent's text gains the ids and the guard against acting on notices.
- `documentation-mcp`: three new tools for every user (`notice_withdraw`, `notice_reply`, `notices_sent`), and the instructions line about notices.
- `documentation-llm-text`: the hook step also installs the `SessionStart` hook and the permission rules, and the guide says to reconnect the MCP after an update.

## Impact

- `packages/db/src/schema/notice/notice.ts`: the columns `kind`, `refers_to_id` and `withdrawn_at`. This needs the user's migration.
- `packages/api/src/v1/notice/`:
  - new `withdraw` and `reply` procedures and `dryRun` on `send`;
  - `listSent` becomes callable with an API key;
  - the outputs gain the kind, the referred notice and the withdrawal;
  - the agent text changes.
- `packages/api/src/v1/mcp/`:
  - the three tools, their registration, annotations and instructions;
  - `MCP_TOOL_NAMES`;
  - the hook entry in `clients/setup.ts`, which gains `SessionStart` and the permission rules.
- `packages/api/src/v1/docs/text/llm-text.ts` and `packages/api/skills/colofon/SKILL.md`.
- `apps/frontend/src/features/profile/notices/`: the withdraw and reply dialogs, and the new states and kinds on the cards.
- `.agents/skills/stack/references/api/mcp.md`.
