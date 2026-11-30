## Why

`/me/avisos` shows the stored notices as two separate lists, «Enviados» and «Recibidos». A reply sits in one tab and the notice it answers in the other, and a withdrawal is one more loose row, so what was said and in answer to what is hard to follow. Users expect a chat: a notice and its replies read together, theirs on one side and the others' on the other.

## What Changes

- **A conversations list.** A new procedure `v1.notice.listConversations` (browser session only, like the received list) returns the caller's conversations of the last 30 days, the most recently active first, paginated. A conversation is a notice and every reply and withdrawal that chains back to it through `refersTo`, limited to the messages the caller sent or received. Each message says whether the caller sent it, and carries its recipients and their receipt times (sent) or the caller's own receipt time (received).
- **`/me/avisos` becomes a chat.** The two tabs give way to a conversation list beside the open conversation, which shows its messages as bubbles (the user's own on the right, others' on the left, with name and time), withdrawals as a centred line, who has received each of the user's messages, and a box to reply at the bottom. «Retirar» stays on the user's own messages, and the reply box answers the latest message addressed to the user, or the one they pick.
- `listSent` and `listReceived` stay unchanged: the documentation MCP's `notices_sent` tool and the history requirement still use them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-notices`: a new requirement for the conversations list, and the «Notices page on the profile» requirement now describes the chat instead of the two tabs.

## Impact

- `packages/api/src/v1/notice/`: a `conversations/` folder (the grouping helper and the handler of `listConversations`), its input and output in `input.ts`/`output.ts`, its wiring in `router.ts`; tests in `packages/api/tests/v1/notice/`. `handler.ts` is untouched.
- `apps/frontend/src/features/profile/notices/`: the page's components and hooks; the conversation list follows the live stream already wired for `v1.notice`.
- No schema change and no migration: conversations are grouped from `refers_to_id` when listed.
