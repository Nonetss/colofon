## Why

People who work on the same infrastructure each run their own agents connected to the same Colofón. When one of them is about to change something shared (the network, a server), the others' agents have no way to know, and may act on a state that is about to change. Colofón already knows who belongs to which organization and already authenticates every agent with the user's API key, so it can carry a short notice from one person to the agents of the others.

## What Changes

- A user can send a **notice** (a short text) to the members of one of their organizations: to specific members, or to the whole organization (everyone but the sender). A notice expires (24 hours by default, at most 7 days).
- Each recipient receives each notice **exactly once**, however many agents they have open: the first agent that asks for that user's notices takes it, and every later ask gets nothing for it.
- New MCP tools, served to every user: `notify` (send a notice) and `notices` (take the caller's pending notices, for agents without the hook).
- A new plain-text endpoint, `POST /mcp/notices`, authenticated with the same API key as `/mcp`, that takes the caller's pending notices and answers them as text ready to be added to an agent's context, or nothing when there are none. It is what a Claude Code `UserPromptSubmit` hook calls on every message the person sends, so the notice reaches the agent the person is talking to at that moment.
- Self-installation: the `/llms.txt` setup procedure gains a step that asks the user whether to install the notices hook in Claude Code and, if they say yes, adds it to `~/.claude/settings.json` with the user's key. The `colofon` platform skill explains the two tools and the hook.
- A history: notices stay 30 days after being sent (their expiry only ends delivery to agents), and a new profile page, `/me/avisos`, shows the notices the user sent, with who already received each one and when, and the ones they received, with whether they reached their agent. Reading the page never marks a notice as received.
- A daily code-scheduled cron deletes notices older than 30 days.
- Two new tables (notices and their recipients). The schema change is proposed here; the user generates and applies the migration.

Out of scope: sending notices from the web UI, pushing a notice into an agent that is idle (it arrives with the person's next message), and agents other than Claude Code getting the hook (they use the `notices` tool).

## Capabilities

### New Capabilities
- `team-notices`: sending notices to organization members or to a whole organization, their expiry, exactly-once delivery per recipient, the `notify` and `notices` MCP tools, the `/mcp/notices` text endpoint for hooks, the 30-day history and its `/me/avisos` page, and the purge of old notices.

### Modified Capabilities
- `documentation-mcp`: the MCP endpoint serves `notify` and `notices` to every user and its instructions mention them.
- `documentation-llm-text`: the `/llms.txt` setup procedure gains the optional step that installs the Claude Code notices hook.

## Impact

- `packages/db/src/schema/`: new `notice` folder with the `notice` and `notice_recipient` tables (needs the user's migration).
- `packages/api/src/v1/notice/`: new oRPC feature (`send`, `take`, `listSent`, `listReceived`, the cron purge), keyed `notice` in the v1 router; `/api/v1/notice/*` appears in `/openapi.json` and `/scalar`.
- `apps/frontend`: the `/me/avisos` page (`pages/me/avisos.astro`, a `profile-notices` surface in `app-surfaces.ts`, a `features/profile/notices` slice) and a `notice` entity icon.
- `packages/api/src/v1/mcp/`: the two tools, their registration, instructions, annotations, `MCP_TOOL_NAMES`, the `/mcp/notices` endpoint and the hook builder in `clients/setup.ts`.
- `apps/backend/src/routers/`: the `/mcp/notices` route.
- `apps/gateway/routes.caddy`: `/mcp/notices` routed to the backend.
- `packages/api/src/v1/docs/text/llm-text.ts` and `packages/api/skills/colofon/SKILL.md`: the setup step and the skill's text.
- `.agents/skills/stack/references/api/mcp.md`: the new tools and endpoint.
