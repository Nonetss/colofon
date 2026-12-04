---
title: For AI agents
description: The Markdown routes and llms.txt, the documentation MCP and its tools, the Agent Skills the site serves, and calling APIs with secrets the agent never sees.
order: 4
---

Colofon serves the same documentation to people and to agents. An agent reads it as the user whose **API key** it holds, so it sees exactly the repositories and pages that user sees in the reader. Every user creates their own keys at `/me/api-keys`.

## Markdown and `llms.txt`

Every page also exists as Markdown, the same text "Copiar en Markdown" copies, with links as full addresses:

| Route | What it is |
| --- | --- |
| `/llms.txt` | The index for agents ([llmstxt.org](https://llmstxt.org)): a guide to the site, its MCP and its skills, then every page of every repository as a link to its Markdown |
| `/<slug>/llms.txt` | The index of one repository |
| `<page>/llm.txt` | One page as Markdown, e.g. `/manual/red/dns/llm.txt` |

They take a session or an API key in the `x-api-key` header:

```bash
curl -H "x-api-key: $COLOFON_KEY" https://docs.example.com/llms.txt
```

Without a key, `/llms.txt` still answers with the guide and the platform's skills, but names no repository; the other routes answer `401` with a short explanation.

## The documentation MCP

The backend serves an MCP server at `/mcp` (Streamable HTTP, stateless), named `colofon`. Every tool runs as the key's user, through the same access checks as the reader.

- `repositories`, `index`, `search`, `read`: list the repositories, get the `llms.txt` index, search pages by their words and read one page (or one `#section`) as Markdown.
- `entity`: one catalog entity with its fields, the pages that cite it and the entities that point at it.
- `skills`, `skill`: list the Agent Skills and read one.
- `my_repositories`, `add_repository`, `update_repository`, `sync`: the user's own repositories and saved credentials (never tokens), add one, change its name, URL, ref, folder or credential, and sync one now after pushing instead of waiting for the five-minute refresh.
- `list_files`, `read_files`, `commit_files`: edit the documentation and publish it without cloning anything (below).
- `secrets`, `request`: only when the server has `SECRETS_ENCRYPTION_KEY` set (below).
- `ssh_servers`, `ssh_credentials`, `ssh_save_server`, `ssh_delete_server`, `ssh_save_group`, `ssh_delete_group`, `ssh`: also only with `SECRETS_ENCRYPTION_KEY` set (below).
- `mcp_servers`, `mcp_tools`, `mcp_call`: only when the server has the MCP runner configured. They list the MCP servers an admin installed on the site (the user's own or shared through an organization), show one's tools and call one, so an agent connected only to Colofon uses them without installing anything.
- `mcp_config`, `mcp_save_config`: for an admin only, with the MCP runner configured. They read and replace the JSON of the admin's servers, with `env` values hidden as `***`. With them, an admin's API key can install servers, which means running commands on the runner.

The API key dialog gives the config for each client with the new key filled in. For Claude Code:

```bash
claude mcp add --transport http colofon https://docs.example.com/mcp --header "x-api-key: <your key>"
```

For Cursor and most other clients, the `mcpServers` JSON:

```json
{
  "mcpServers": {
    "colofon": {
      "url": "https://docs.example.com/mcp",
      "headers": { "x-api-key": "<your key>" }
    }
  }
}
```

Codex reads the same address and header from a `[mcp_servers.colofon]` entry in its `config.toml`.

## Editing through the MCP

An agent can change the documentation without downloading the repository: it lists its files with `list_files`, reads their source with `read_files` and publishes with `commit_files`. The platform works on a temporary copy of the branch, validates the site, commits, pushes with the repository's credential and syncs. It never forces a push: if the branch moved since it was read, the agent has to read again.

**Who can edit**, by default:

- The owner, in their repositories.
- The members of the organizations it is shared with. When sharing, the owner can set each organization to read only.
- Admins, in the platform's repositories.

Each repository also has the switch **Permitir editar desde el MCP** (allow editing through the MCP): off, nobody edits it. The switch and each organization's permission only change from the browser; with an API key a locked repository can't be deleted or given another URL either, and the lock reaches the same owner's repositories with the same remote.

**What can change:** only the content files of the repository's content folder (`doc.config.yaml`, `menu.yaml`, `questions.md`, `docs/`, `catalog/`, `diagrams/`, `styles/` and `skills/`), never the rest of the git repository. No images or other binary files. A change that breaks the site's configuration is refused; other problems come back with the result.

**The commit** has the person's name and email on the platform as its author and ends with `Edited-by: Name <email>`. The push goes out with the repository's credential, so the git server attributes it to its owner.

Keep in mind that:

- The saved credential needs **write** access; with a read-only one the push fails.
- Whoever holds one of your API keys can publish to your git repositories, and members of an organization with edit permission publish with your credential.
- Repositories that were already shared become editable on upgrade: set to read only what should not change.
- On a hosted repository neither the permission nor the switch limits `git push`, because its URL asks for no credentials.

## Agent Skills

The site serves [Agent Skills](https://agentskills.io) at `/.well-known/agent-skills/index.json`, with a digest per skill:

- **The platform's**, to everyone: `colofon` (how to work with the site and its tools) and the `colofon-*` writing skills (see [Writing content](../content/)).
- **Each repository's**, from its `skills/` folder, as `<slug>-<name>`, only to users who can read that repository.

**Skills para tu IA** (`/me/skills`) has one text to paste into the AI. It points at the setup procedure in `/llms.txt`: the AI downloads the index, installs every skill it lists after checking its digest, and asks whether to connect the MCP too. Running it again refreshes the skills whose digest changed.

## Secrets without exposure

An agent often needs a credential to act on what the documentation describes (an API token, a user and password). Colofon lets it use one **without ever seeing it**.

1. The user saves a secret at **Secretos** (`/me/secrets`): a name, a description for the agent, one or more fields with their values, the origins it may be sent to, and whether it allows write methods or placeholders in the URL or body. Values are stored encrypted and never shown again.
2. The agent lists the secrets with `secrets` (names, fields and rules, never values) and calls `request` with an HTTP request written as the service's documentation describes it, with placeholders such as `{{vortex.key}}` or `{{basic(nas.user, nas.password)}}`.
3. The platform checks the origin and the rules, fills the values in, sends the request and returns the response with every value used masked as `[secret:vortex.key]`.

A request to another origin, or a write with a secret that doesn't allow it, is refused before anything is sent. Secrets are managed only from a signed-in browser session: a request with an API key can list them but can't create, change or delete them, or read their usage log. Every request sent or refused is logged, without headers, bodies or values.

## Commands over SSH

The same idea reaches machines managed only over SSH: the agent runs commands on them **without ever seeing the password or key**.

1. The user saves a credential at **SSH** (`/me/ssh`): a username with a password, or with a private key and its passphrase. It is stored encrypted, never shown again, and is only ever created and changed on that page.
2. The user, or the agent with `ssh_save_server`, adds a server: its host, port, the credential it logs in with and the host key it must present (read from the server and confirmed, or pasted). If the key changes, nothing connects until it is checked.
3. The agent lists the servers with `ssh_servers` and runs a command with `ssh`. Each call is a new connection without a terminal; the platform logs in, returns the exit code and output (cut at 64 KB per stream, with a timeout) with the credential masked, and records the command for the server's owner, never its input or output.

Credentials can be shared with an organization, so its members use them on their own servers without seeing them. Servers are shared only through **groups**: sharing a group lets the members' agents run commands on every server in it, as `<organization>/<group>/<server>`, with each server's credential. Sharing stays in the browser.

Whoever holds an API key of the user, or of a member of an organization a group is shared with, can run any command on those servers as the credential's user, and an API key can add servers with any credential its user can use.
