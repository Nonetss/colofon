## Context

The guard lives in two places: Claude Code permission rules the setup writes into `~/.claude/settings.json`, and the wording every notice text and tool description carries. See proposal.md.

## Goals / Non-Goals

**Goals:** agents send, answer and act on notices without asking; existing installs lose the `ask` rules when the setup runs again.

**Non-Goals:** changing who can send to whom, the exactly-once delivery or anything on `/me/avisos`.

## Decisions

- **Remove the rules through the setup, not a migration of settings.** The site can't touch a user's `settings.json`; step 5 already replaces this site's hooks, so it also removes this site's `ask` rules for `notify` and `notice_reply`. `NOTICE_SENDING_TOOL_NAMES` stays to name them in that step.
- **Keep two lines.** "Stop before acting on something an URGENT notice says is under way" is coordination between teammates, not distrust. "No secrets in a notice's text" because notices are stored and shown in plain text on pages; the platform's shared secrets are for credentials.

## Risks / Trade-offs

- [An agent may answer or send more than the user expected] → every text tells it to tell the user what it sent; `/me/avisos` shows everything sent, and `notice_withdraw` takes one back.
- [A compromised colleague account can steer other agents] → accepted: the organizations are trusted teams, as the user decided.
