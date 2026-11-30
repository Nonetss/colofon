## Why

A notice today goes to people, and only reaches an agent once, through the hook or `notices`. The warnings that matter most are about a shared resource: «estoy cambiando la red de proxmox-1». Someone else's agent may act on that server hours later, after it already received and forgot the notice. Or its user may reach it through another organization and never have been a recipient. Also, nothing says when a change happens or how serious it is, so an agent can't tell whether something is under way right now.

## What Changes

- **Notices about a resource.** `notify` can tie a notice to one of the resources the sender can use, named as the agent sees it:
  - an SSH server, an SSH server group, an API or a repository;
  - its recipients are, by default, everyone who can use that resource, in every organization it is shared with, the sender left out. Named recipients must be among them;
  - such a notice belongs to no single organization.
- **Shown where it matters.** While a resource notice is in force, it is added to the result of every `ssh` (on that server or a group holding it), `api_call` and `commit_files` call on that resource, for anyone but the sender. This happens even if their agent already received it, and whether or not they were a recipient.
- **When and how serious.**
  - A notice can carry a window (`startsAt`, `endsAt`, such as a maintenance from 18:00 to 19:00); its expiry is then the window's end.
  - It carries a level (`info`, `warning`, `urgent`; `info` by default).
  - The agent's text shows the level, and whether the window is ahead, under way or over.
- **History and page.** They show the resource, the window and the level.
- **Schema.** `notice` gains the resource (kind, id and name), the window and the level, and its organization becomes optional. The user generates and applies the migration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `team-notices`: resource notices, their recipients and how they show in the tools that use the resource; the window and the level; the history and the page show them.
- `documentation-mcp`: the instructions mention resource notices.

## Impact

- `packages/db/src/schema/notice/notice.ts`: the columns `resource_kind`, `resource_id`, `resource_name`, `level`, `starts_at` and `ends_at`, an index on the resource, and `organization_id` made nullable. This needs the user's migration.
- `packages/api/src/v1/notice/`:
  - resolving a resource by name for the caller, and its audience;
  - the send rules, the window and the level;
  - the take, which also accepts notices without an organization;
  - a new `about` procedure, the outputs and the agent text.
- `packages/api/src/v1/mcp/`: `notify`'s inputs and description, and `ssh`, `api_call` and `commit_files` adding the notices about their resource to their result. These three tools gain the notice client in their scope.
- `apps/frontend/src/features/profile/notices/`: the resource, the window and the level on the cards.
- `packages/api/src/v1/docs/text/llm-text.ts`, `packages/api/skills/colofon/SKILL.md` and `.agents/skills/stack/references/api/mcp.md`.
