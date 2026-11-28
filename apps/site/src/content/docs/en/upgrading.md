---
title: Upgrading
description: Update a running installation, pin one build, and check that the content repositories still match the platform.
order: 10
---

## The usual upgrade

From the directory that holds `compose.prod.yml` and `.env`:

```bash
docker compose -f compose.prod.yml --env-file .env pull
docker compose -f compose.prod.yml --env-file .env up -d --remove-orphans
```

The backend applies any new database migration when it starts, and syncs every content repository again, so there is no separate step. Upgrade the four images (gateway, frontend, backend and MCP runner) together: they are built from the same commit. Take a [backup](../deploy/#what-to-back-up) first.

When a release changes the compose file itself, download it again before pulling:

```bash
curl -fsSL https://raw.githubusercontent.com/Nonetss/colofon/main/compose.prod.yml -o compose.prod.yml
```

## Moving to 0.8.0

0.8.0 adds SSH servers: an agent connected to the MCP runs commands on the user's machines with credentials it never sees (see [Agents](../agents/#commands-over-ssh)). The usual upgrade is enough: the compose file and `.env` don't change, and the backend creates the new tables when it starts.

- It needs `SECRETS_ENCRYPTION_KEY`, like the secrets. Without it `/me/ssh` says SSH is not configured and the MCP doesn't list the SSH tools.
- The backend container opens the SSH connections itself, so it must reach the servers' hosts and ports from its network.

## Moving to 0.7.0

0.7.0 adds hosted MCP servers and a new service in the compose file, `mcp-runner`. On an older install, before `up`:

1. Download `compose.prod.yml` again, with the command above.
2. Add the runner's token to `.env`. Without it the `mcp-runner` container doesn't start and keeps restarting:

```bash
printf 'MCP_RUNNER_TOKEN=%s\n' "$(openssl rand -hex 32)" >> .env
```

The backend creates the new tables when it starts. An install made with this release's bootstrap script already has the token.

## Pin a build

`compose.prod.yml` uses the `:main` tag of `ghcr.io/nonetss/colofon-gateway`, `colofon-frontend`, `colofon-backend` and `colofon-mcp-runner`. Every build of `main` is also published as `main-<sha>`, with the first eight characters of the commit. To stay on one build, change the four `image:` lines to the same `main-<sha>` tag.

## The content contract

The platform and the content repositories are versioned apart. Each repository says which version of the contract it is written for in its `doc.config.yaml`:

```yaml
contract: "2"
```

Version 2 names every key in English. A repository still written for version 1 (`plataforma: "1"`, the same keys in Spanish) is still read and published, with a notice on its home saying its contract is superseded; the `colofon-documentation` writing skill maps each key to its new name. Upgrading the platform does not require touching the content. A repository that declares a version the platform does not know is reported as invalid on sync, and the platform keeps serving its last valid version.
