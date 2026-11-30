## MODIFIED Requirements

### Requirement: Documentation index for AIs

The web SHALL serve `/llms.txt`, an index following llmstxt.org, as `text/plain; charset=utf-8`. It SHALL start with a level 1 heading with the documentation's name, a quote with a one-line summary, and then the agent guide, in Spanish, for an agent that has only been given the site's address. The guide SHALL say:

- that every page has its Markdown at `<page>/llm.txt`, and that the pages, `/<slug>/llms.txt`, the MCP and the projects' skills need a session or an API key in the `x-api-key` header;
- that the user creates the key at the full address of the API keys page, `/me/api-keys`;
- how to connect the MCP, with the full address of `/mcp` and the names of its tools. For Claude Code:
  - first, a command that saves the key, with a placeholder, in the site's key file `~/.config/colofon/<host>.key`, readable only by the user;
  - then a `claude mcp add-json` command adding the MCP at user scope with a `headersHelper` that prints the `x-api-key` header read from that file;
- that rotating the key is overwriting that file and reconnecting the MCP, and that tools added to the site after an update appear only once the MCP is reconnected (in Claude Code, `/mcp`);
- a setup procedure, under a level 2 heading of its own, that an AI follows to configure itself with no further step by the user beyond the questions of steps 4 and 5:
  1. read the skills index at its full address (`agent-skills`), sending the key when the user gave one;
  2. install every skill it lists in the AI's personal skills folder (in Claude Code, `~/.claude/skills/`), replacing an earlier copy: a `skill-md` entry by saving its `url` as `<name>/SKILL.md`, an `archive` entry by downloading its `url` and extracting it into `<name>/`; in both cases checking that the downloaded bytes match the entry's `digest` before saving, and skipping an entry that doesn't;
  3. tell the user which skills were installed, and that repeating the procedure refreshes them when the index shows another digest;
  4. ask the user whether they want the MCP installed too and wait for the answer, connecting it as the guide explains only if they say yes;
  5. when the AI is Claude Code and the user has given an API key:
     - explain that the notices hook brings the notices their colleagues send them through Colofón, each one once, when a session opens and with every message the user writes;
     - explain that Claude Code will ask them before the agent sends a notice or answers one;
     - ask whether they want it installed and wait for the answer;
     - if they say yes, add to `~/.claude/settings.json`:
       - a `SessionStart` and a `UserPromptSubmit` command hook with the same command. It calls `POST /mcp/notices` at its full address with the key read from the site's key file in the `x-api-key` header (saving the file first if step 4 didn't), and gives up silently after a few seconds or on any error, so it never blocks a session or a message;
       - `permissions.ask` rules for the site's `notify` and `notice_reply` tools, named after the name the MCP was connected under;
     - keep every other setting, hook and rule of the file, replacing earlier hooks and rules of the same site instead of adding second ones;
  
  with example commands, the key as a placeholder, that download the index and one skill of each type, and the hook's entry for `settings.json`;
- each platform skill as a Markdown link to its `url` with its description.

Without a credential, the index SHALL be that guide followed by a line saying that with an API key it also lists the repositories, their pages and their skills, and it SHALL NOT name any repository.

With a credential, the guide SHALL be followed by one level 2 section per available repository, ordered as the reader's navigation orders them and titled with the repository's display title. Each section SHALL list, depth first in navigation order, the repository's home (when it has one) and every section and page, the generated catalog type pages included. Each SHALL be a Markdown link to its `llm.txt` on the public origin, followed by `: <description>` when the description is not empty. A page SHALL be labelled with the group of `menu.yaml` it is in (when the repository has one), the sections above it and its own title, joined by ` / `. A group SHALL NOT be listed as a line of its own, since it has no page. When the repository serves skills, its section SHALL end with a level 3 heading `Skills` listing each of them as a Markdown link to its `SKILL.md` with its description. Repositories without readable content SHALL be left out.

#### Scenario: Two repositories

- **WHEN** the repositories `acme` (title "Acme") and `trabajo` (title "Trabajo") both have content and a signed-in user requests `/llms.txt`
- **THEN** the index SHALL hold the guide, then a `## Acme` section followed by a `## Trabajo` section, each listing its own pages

#### Scenario: Nested page

- **WHEN** the repository `acme` has the section "Red" holding the page "DNS" described as "Resolución de nombres" and the public origin is `https://docs.example.org`
- **THEN** its section SHALL hold the line `- [Red / DNS](https://docs.example.org/acme/red/dns/llm.txt): Resolución de nombres`

#### Scenario: Page inside a group

- **WHEN** the `menu.yaml` of `acme` lists the folder `red` in the group "Infraestructura", and `red` holds the page "DNS"
- **THEN** its section SHALL hold the line `- [Infraestructura / Red / DNS](https://docs.example.org/acme/red/dns/llm.txt): Resolución de nombres`

#### Scenario: Repository not synced yet

- **WHEN** the repository `nuevo` has no readable content
- **THEN** `/llms.txt` SHALL hold no section for it

#### Scenario: Agent without a key

- **WHEN** a request without session or API key asks for `/llms.txt` and the public origin is `https://docs.example.org`
- **THEN** the response SHALL be status 200 with the guide, holding `https://docs.example.org/me/api-keys`, `https://docs.example.org/mcp`, `https://docs.example.org/mcp/notices`, `https://docs.example.org/.well-known/agent-skills/index.json`, the setup procedure, a link to `https://docs.example.org/.well-known/agent-skills/colofon/SKILL.md` and a link to `https://docs.example.org/.well-known/agent-skills/colofon-diagrams.tar.gz`, and no repository section

#### Scenario: Repository skills

- **WHEN** a signed-in user requests `/llms.txt` and `acme` serves the skill `acme-deploy`
- **THEN** the `## Acme` section SHALL end with `### Skills` and a link to `https://docs.example.org/.well-known/agent-skills/acme-deploy/SKILL.md` with its description

#### Scenario: Setup procedure

- **WHEN** an AI given only the site's address reads `/llms.txt`
- **THEN** the guide SHALL hold the setup procedure, with steps to install both `skill-md` and `archive` skills checking their digests, the MCP as an optional step, and the Claude Code notices hook, holding `https://docs.example.org/mcp/notices` for both `SessionStart` and `UserPromptSubmit`, reading the key from `~/.config/colofon/docs.example.org.key`, and the `ask` rules for `notify` and `notice_reply`, as an optional last step

#### Scenario: One key file per site

- **WHEN** an AI reads the guide of `https://docs.example.org` to set up Claude Code
- **THEN** the guide SHALL save the key in `~/.config/colofon/docs.example.org.key`, add the MCP with a `headersHelper` reading that file, and its notices hook SHALL read the same file, holding the key nowhere else
