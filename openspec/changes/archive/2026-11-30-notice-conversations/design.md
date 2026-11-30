## Context

A notice row stores `refers_to_id`: a reply points at the notice it answers (and is sent to that notice's sender only), a withdrawal at the notice it withdraws (sent to those who had received it). There is no conversation id. `listSent` and `listReceived` page the caller's sent and received rows separately, and the history keeps 30 days. A colleague's agent is editing `notice/handler.ts` concurrently, and the frontend already refetches every `v1.notice` read when the live stream announces a notice change.

## Goals / Non-Goals

**Goals:**

- One read that returns whole conversations, so a conversation is never split across pages.
- A chat-like page built on it, reusing the existing reply and withdraw mutations.

**Non-Goals:**

- Starting a conversation from the page: notices are still sent by agents.
- Group-chat semantics: a reply still goes only to the sender of what it answers; the page shows what each user sent or received, nothing more.
- Changing `listSent`, `listReceived` or the MCP tools.

## Decisions

**Group in memory over the caller's 30-day history, no schema change.** The handler reads the ids, `refers_to_id` and dates of every notice the caller sent and every notice addressed to them in the history (two light selects), walks each one's `refers_to_id` chain while the parent is among them to find its conversation's first message, and orders conversations by their latest message. It then loads the full rows and recipients only for the requested page. Alternatives: a recursive CTE (not supported by the tests' fake database, and harder to page), or a stored `conversation_id` column (a migration and a backfill for something derivable). The history is bounded to 30 days per user, so the light read stays small.

**Keyset cursor on (latest activity, first message id).** The same `encodeKeysetCursor` format as the other lists; the page is cut in memory after sorting.

**Its own folder.** The grouping is a pure helper (`notice/conversations/threads.ts`) with its own tests, and the procedure's handler lives in `notice/conversations/handler.ts`, wired from `notice/router.ts`, like `content/methods/` splits the content handler. This keeps `notice/handler.ts`, edited by others, untouched.

**Session only.** Like `listReceived`, the list holds what was addressed to the caller; agents get those by taking them, so an API key is refused.

**The page is master-detail.** A list of conversations and the open one side by side from the container's `@3xl`, taking turns below with a back button. The open conversation is kept in component state, falling back to the first; the reply box targets the latest message addressed to the user that isn't a withdrawal, and «Responder» on another of them retargets it. Own bubbles take the muted fill on the right, others' the quiet box on the left, so the page keeps the monochrome system; withdrawals are a centred micro-caps line.

## Risks / Trade-offs

- [A user with thousands of notices in 30 days makes the light read large] → it selects four columns over indexed `sender_id`/`user_id`, and the history purge bounds it; a stored conversation id can come later without changing the contract.
- [Two conversations can look alike when one notice's root left the history] → the oldest message still kept starts it, as the spec says; the page shows the quoted beginning of what a reply answers when its parent is gone.
