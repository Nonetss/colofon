## Context

- **Delivery.** Notices are delivered once per recipient by `v1.notice.take`. Withdrawals and replies are notices of their own `kind` (`team-notices-manage`).
- **Sharing.** Every shareable resource is shared per organization:
  - `ssh_server_group_share` for SSH groups;
  - `open_api_share` for APIs;
  - `content_repository_share`, with `can_edit`, for repositories.

  A shared resource is usable by an organization's members only while its owner is a member too, as `sharedServersOf` and `sharedApisOf` require.
- **Addressing.** The MCP addresses a resource by the name its caller sees: own by name, shared as `<organization>/…`. `resolveServer` and `resolveApi` resolve those for a user. Repositories go by slug through `audienceOfUser` and `findRow`.

## Goals / Non-Goals

**Goals:**

- A notice about a resource reaches, and shows to, everyone who can use the resource, across organizations, as the user chose.
- The tools that act on a resource show the notices about it while they are in force, without touching how those tools execute.
- A level and a window that tell an agent how serious something is and whether it is happening now.

**Non-Goals:**

- Notices about hosted MCP servers or secrets.
- Showing notices on read-only tools (`ssh_servers`, `api_operations`, `list_files`).
- Re-checking a recipient's access when they take a resource notice.

## Decisions

### Columns on `notice`

```
organization_id  text null              -- was not null; null for a resource notice
resource_kind    text null              -- 'ssh_server' | 'ssh_group' | 'api' | 'repository'
resource_id      uuid null              -- no foreign key: it points at four tables
resource_name    text null              -- the resource's own name or slug, for display
level            text not null default 'info'   -- 'info' | 'warning' | 'urgent'
starts_at        timestamp null
ends_at          timestamp null
index (resource_kind, resource_id)
```

- `resource_name` keeps the name, not the address. Each viewer reaches the resource by a different address (`proxmox-1` for its owner, `acme/infra/proxmox-1` for others). The text says «server proxmox-1».
- When the resource is deleted, its notices stay in the history and simply stop matching anything.
- `organization_id` becomes nullable instead of choosing one organization for a resource notice. The audience spans organizations, and pretending otherwise would break the take's membership check.

### The take

The deliverable subquery's membership joins become:

```
organization_id is null
or (exists recipient membership and exists sender membership)
```

A resource notice's recipients were fixed by their access when it was sent. Re-checking access per kind inside the take would mean four extra joins on the hot path of the hook, for an edge case that only lets a just-removed person see one last notice.

### Resolving a resource and its audience

`src/v1/notice/resource.ts`:

- `resolveNoticeResource(userId, { kind, name })` returns `{ kind, id, name } | null`:
  - `ssh_server`: `resolveServer`;
  - `ssh_group`: an own group by name, or a share of `<organization>/<group>` whose organization the user and the owner belong to;
  - `api`: `resolveApi`;
  - `repository`: `findRow` over `audienceOfUser`.
- `resourceAudience(resource)` returns the users who can use the resource, one query per kind, distinct, by name:
  - the owner;
  - the members of each sharing organization where the owner is a member. For a server, the organizations sharing any of its owner's groups that hold it; for a repository, only shares with `can_edit`;
  - for a platform repository, the users with role `admin`.
- `relatedResources(resource)` returns what a notice may be attached to: the resource itself, and for a server also the groups holding it.

### Sending

`send` branches on `resource`:

- **With `organization` too:** `BAD_REQUEST`.
- **Unknown:** `NOT_FOUND` "No puedes usar ese recurso".
- **Members:** the audience, then the existing `resolveRecipients` with the audience as the roster. Its error lists the audience.
- **Stored:** `organization_id` null, `whole_organization` true when `to` is empty. That reads «to everyone who can use it».

The window and level are validated before any read: `noticeTiming(input, now)` returns `{ startsAt, endsAt, expiresAt }` or throws `BAD_REQUEST`.

### Showing them with the tools: `v1.notice.about`

```
about: protectedProcedure, GET, input { kind, name }, output { notices: AboutNotice[] }
```

`about` resolves the resource for the caller, returning an empty list when the caller can't use it. Then it reads the notices that:

- are on any related resource;
- have `kind = 'notice'`;
- are not withdrawn and not expired;
- were sent by someone other than the caller.

They are ordered by level (urgent first), then oldest first. This is the same rule a recipient-less take would apply.

The MCP tools call it after their own work:

- `ssh` with `{ kind: "ssh_server", name: input.server }`;
- `api_call` with `{ kind: "api", name: input.address }`;
- `commit_files` with `{ kind: "repository", name: input.slug }`.

They append `resourceNoticesText(notices)` to their text. A thrown error from `about` is swallowed: a notice is never a reason for a command to fail. The three tool functions get the `NoticeClient` (now also with `about`) beside their own client. Their registrations already receive the `McpScope`, which has `notice`.

Alternative considered: adding `notices` to the outputs of `runSshCommand`, `executeApiCall` and `commitChanges`. That ties three features to notices. `about` keeps them unaware, at the price of resolving the address twice.

### Text

- **Items:** each item of `noticesText` and `resourceNoticesText` starts with `URGENT: ` or `WARNING: ` for those levels.
- **Window:** it reads `, from 2026-11-30 18:00 to 19:00 UTC (under way)`. The state is `starts in 2 h`, `under way` or `over`, from the reading time. A window across days spells both dates.
- **Resource:** a resource notice reads `about server proxmox-1, to everyone who can use it` where an organization notice reads `acme, to the whole organization`.

### Frontend

- **Resource cards:** a resource notice shows its kind and name where an organization notice shows the organization, and «Todos los que lo usan» for its whole audience.
- **Level:** `warning` and `urgent` get a `StatusTag` («Aviso», «Urgente»).
- **Window:** a meta line «De 18:00 a 19:00». Helpers in `model/notice-labels.ts`, with tests.

## Risks / Trade-offs

- [`about` costs an extra resolution per `ssh`, `api_call` or `commit_files` call] → One or two indexed queries. The resource index makes the notice lookup cheap.
- [Someone from another organization sees the sender's name and message on a shared server] → This is what the user chose: everyone who can use it.
- [A recipient who loses access still takes a resource notice already sent] → Accepted, see "The take".

## Migration Plan

The user generates and applies the migration:

- the new nullable columns;
- `level` with a default;
- `organization_id` dropping `NOT NULL`;
- the index.

Existing rows keep their organization and become `info` with no window. To roll back, redeploy the previous version before any resource notice exists, since the old code assumes an organization.

## Open Questions

None.
