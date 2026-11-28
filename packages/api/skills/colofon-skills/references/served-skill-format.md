# Served-skill format

`skills/<name>/SKILL.md`, optional, never required. These rules are the
contract; the platform checks them on every sync.

## The file

```
skills/
└── operate/
    └── SKILL.md
```

- One folder per skill under `skills/`; the folder name is the skill's
  `name`: lowercase letters, digits and single hyphens, up to 64 characters.
  The platform checks it on every sync: a skill whose folder name, `name`
  or `description` breaks the rules is reported on the home and not served.
- Keep each served skill to its one `SKILL.md`: it is read whole and stays
  thin, so it has nothing to route to (the platform serves only that file;
  any other file in the folder is ignored).
- It follows the **Agent Skills** format: YAML front matter, then the
  instructions in Markdown.

```markdown
---
name: operate
description: How to operate the Acme API documented on this site (its services, its environments, its releases) … Use it before deploying, rolling back or changing the configuration of any Acme service, or when the user asks where something runs.
---

# Operating the Acme API

Read the site live: this copy only says where to look and the rules that
never change. …
```

| Key | What it is |
| --- | --- |
| `name` | Required. The folder name. |
| `description` | Required, up to 1024 characters. What it covers in one clause, then **when to use it** ("Use it before…, or when…"): agents decide to load it from this line alone. |

## What it may say

| May say | Example |
| --- | --- |
| Where to read the live documentation | "Start at the repository's `llms.txt`; every page has its Markdown at its address followed by `/llm.txt`" |
| Which pages or catalog types decide what exists | "The services are the `services` catalog type; the environments, `environments`" |
| The rules that never change, each in one line | "Never deploy to production outside the release pipeline", "Secrets live in the vault, never in a file" |
| How to check the work | "After a change, the service's page says how to check it is healthy" |
| Where to send the reader for detail | "Rolling back is the `operations/rollback` page" |

## What it may not say

| May not | Why |
| --- | --- |
| Inventories, addresses, versions, catalog data | They change; they live in the pages and the catalog |
| A procedure step by step | It belongs on a page; the skill links it |
| What every site shares beyond the fixed rules | The platform explains it itself (its `colofon` and `colofon-*` skills, its schemas) |
| How this repository is written (its menu groups, its header fields) | That is for the agent writing **here** (`AGENTS.md` «Este sitio») |
| A secret, or a request for one | Everything here is published and read by agents |

## Reported

| Written | Effect |
| --- | --- |
| A folder name that isn't lowercase letters, digits and single hyphens | Not served; the problem shows on the repository's home |
| `name` different from the folder name | Same |
| `description` missing, or over 1024 characters | Same |
| Other files in the folder | Ignored |

The repository's other skills are still served when one fails.

## How agents get it

The platform publishes each skill as the repository's slug followed by its
name (`operate` in a repository `acme-api` is `acme-api-operate`), with the
front matter's `name` rewritten to match, so two projects can each have
their own `deploy`.

| Address | What it is |
| --- | --- |
| `/.well-known/agent-skills/index.json` | The skills the caller can see, in the Agent Skills discovery format: name, description, address and SHA-256 digest of each |
| `/.well-known/agent-skills/<name>/SKILL.md` | One skill |

- Without credentials the index lists only the platform's skills; with an
  API key, also those of every repository the user can read.
- A served skill is a single file, listed with `type: "skill-md"`. Only the
  platform's skills with `references/` are listed as `type: "archive"`, a
  `.tar.gz` with the `SKILL.md` at its root. The digest covers the exact
  bytes downloaded.
- «Configurar tu agente», in the platform's `/llms.txt`, tells an agent how
  to install them all; the MCP offers them with `skills` and `skill`.

A copy an agent keeps is a snapshot: that is why the skill points at the
live pages.

## Length

The platform's own `colofon` is a single short file. Keep a served skill under a screen or two:
if it grows, something in it belongs on a page.
