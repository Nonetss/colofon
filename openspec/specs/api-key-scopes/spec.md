# api-key-scopes Specification

## Purpose
Lets any user limit what an API key of theirs reaches: which of their organizations, whether their own personal resources, and which kinds of action from a fixed permission catalog, so an agent can be handed a key narrower than its user.

## Requirements

### Requirement: Key scope

Every API key SHALL have a scope made of an organization part and a permission part:

- **Organizations**: either `all` (every organization the user belongs to, now or later) or a list of organization ids; plus a `personal` flag saying whether the key reaches the user's own resources. Only a key of `all` organizations MAY have `personal` on: a key limited to a list of organizations SHALL have it off, whatever was asked or stored.
- **Permissions**: either `all` or a set of permissions from the catalog below.

A key whose organizations are `all`, whose `personal` flag is on and whose permissions are `all` SHALL be an **unlimited** key and behave exactly as an API key did before this capability; any other key SHALL be a **limited** key. A key created before this capability SHALL be unlimited.

The permission catalog SHALL be:

| Permission | What it allows |
| --- | --- |
| `repositories:manage` | listing the user's own repositories and git credentials, adding a repository, syncing a repository |
| `content:edit` | listing, reading and committing a repository's source files |
| `notices:read` | taking the user's pending notices and listing the notices they sent |
| `notices:send` | sending, answering and withdrawing notices |
| `secrets:use` | listing the user's secrets and sending requests with them |
| `ssh:run` | listing SSH servers and credentials and running commands |
| `ssh:manage` | creating, changing and deleting the user's SSH servers and groups |
| `apis:call` | listing APIs and their operations, calling them and uploading to them |
| `apis:manage` | saving, reading back and deleting the user's own APIs |
| `mcp:call` | listing hosted MCP servers and their tools, calling them |
| `mcp:configure` | reading and replacing the admin's hosted MCP configuration |
| `admin` | the procedures reserved to site admins |

Reading the documentation (repositories the key can see, their pages, search, catalog entities, skills, and the `llms.txt` and Markdown routes) SHALL be allowed to every key and SHALL NOT be a permission. `mcp:configure` and `admin` SHALL only be grantable to a key whose user is an admin.

#### Scenario: Existing key keeps full access

- **WHEN** a key created before this capability is used after it ships
- **THEN** it SHALL reach every organization of its user, their personal resources and every MCP tool, as before

#### Scenario: Non-admin asks for an admin permission

- **WHEN** a user who is not an admin creates or updates a key with `admin` or `mcp:configure` among its permissions
- **THEN** the system SHALL reject the request as `BAD_REQUEST` and leave the key unchanged

#### Scenario: Organization the user doesn't belong to

- **WHEN** a user creates or updates a key listing an organization they are not a member of
- **THEN** the system SHALL reject the request as `BAD_REQUEST`

### Requirement: Organization scope narrows shared access

For a request authenticated with a limited key whose organizations are a list, every resource reached through an organization (repositories, secrets, SSH server groups and credentials, APIs and hosted MCP servers shared with an organization, notices to and from organization members, and the organizations a notice can be sent to) SHALL be resolved as if the user were a member only of the listed organizations that they still belong to. A listed organization the user has since left SHALL grant nothing.

#### Scenario: Key limited to one organization

- **WHEN** a user who belongs to organizations A and B uses a key limited to A and lists their SSH servers
- **THEN** the result SHALL include the servers of groups shared with A and SHALL NOT include those shared only with B

#### Scenario: Resource outside the scope

- **WHEN** that key runs a command on a server reached only through B, or calls an API or secret shared only with B
- **THEN** the system SHALL answer as it does for a server, API or secret the user cannot use

#### Scenario: Notice to an organization outside the scope

- **WHEN** that key sends a notice to organization B
- **THEN** the system SHALL refuse it as it does for an organization the user doesn't belong to

### Requirement: Personal scope

For a request authenticated with a key whose `personal` flag is off, the user's own resources (their repositories, secrets, SSH servers and groups, APIs and hosted MCP servers) SHALL be hidden, except those the user shares with an organization in the key's scope, which SHALL be reached as through that organization. Repositories of the site, owned by no user, SHALL stay visible to every key.

#### Scenario: Personal resources excluded

- **WHEN** a key with `personal` off lists the user's secrets
- **THEN** the result SHALL NOT include a secret the user owns and shares with no organization in the key's scope

#### Scenario: Own resource shared with an organization in scope

- **WHEN** a key limited to organization A with `personal` off lists the user's SSH servers, and the user owns a group shared with A
- **THEN** the result SHALL include that group's servers

#### Scenario: Site repository

- **WHEN** a key with `personal` off and no organizations lists the repositories
- **THEN** the result SHALL include the site's repositories owned by no user

### Requirement: A limited key acts as a member of its organizations

A key whose organizations are a list SHALL act with what its organizations allow and no more: creating or changing such a key SHALL store `personal` off, and a stored key with a list and `personal` on SHALL be read with it off. A key without personal resources SHALL edit a repository of its user (`content:edit`) only through a share with edit permission to an organization the key reaches, as another member of that organization would, and not for being its owner. A share with edit permission to an organization the key does not reach SHALL NOT allow editing.

#### Scenario: Asking for personal resources on a limited key

- **WHEN** a user creates or updates a key limited to organization A with `personal` on
- **THEN** the stored key SHALL have `personal` off

#### Scenario: Owner's repository shared read-only

- **WHEN** a key limited to organization A edits a repository its user owns and shares with A without edit permission
- **THEN** the system SHALL refuse it as `FORBIDDEN`, as it does for a member of A who doesn't own it

#### Scenario: Owner's repository shared with edit permission

- **WHEN** that key edits a repository its user owns and shares with A with edit permission
- **THEN** the system SHALL allow it

#### Scenario: Edit share outside the scope

- **WHEN** that key edits a repository shared read-only with A and with edit permission only with organization B
- **THEN** the system SHALL refuse it as `FORBIDDEN`

### Requirement: Permissions on the documentation MCP

For a request authenticated with a limited key, the documentation MCP SHALL list and serve only the documentation tools and the tools whose permission the key holds, and its instructions SHALL describe only those tools. A tool the key lacks SHALL be absent from `tools/list`, and calling it SHALL fail as an unknown tool. `POST /mcp/notices` SHALL answer a key without `notices:read` with no notices.

| Tools | Permission |
| --- | --- |
| `repositories`, `index`, `search`, `read`, `entity`, `skills`, `skill` | always |
| `my_repositories`, `add_repository`, `update_repository`, `sync` | `repositories:manage` |
| `list_files`, `read_files`, `commit_files` | `content:edit` |
| `notices`, `notices_sent` | `notices:read` |
| `notify`, `notice_reply`, `notice_withdraw` | `notices:send` |
| `secrets`, `request` | `secrets:use` |
| `ssh_servers`, `ssh_credentials`, `ssh` | `ssh:run` |
| `ssh_save_server`, `ssh_delete_server`, `ssh_save_group`, `ssh_delete_group` | `ssh:manage` |
| `apis`, `api_operations`, `api_operation`, `api_call`, `api_upload` | `apis:call` |
| `api_save`, `api_document`, `api_delete` | `apis:manage` |
| `mcp_servers`, `mcp_tools`, `mcp_call` | `mcp:call` |
| `mcp_config`, `mcp_save_config` | `mcp:configure` |

The tools that already depend on the server's configuration (secrets enabled, hosted MCP runner configured, the user being an admin) SHALL keep depending on it as well.

#### Scenario: Key without SSH

- **WHEN** a limited key without `ssh:run` or `ssh:manage` lists the MCP's tools
- **THEN** no SSH tool SHALL be listed and the instructions SHALL NOT mention SSH

#### Scenario: Key that can read but not send notices

- **WHEN** a limited key with `notices:read` but without `notices:send` lists the MCP's tools
- **THEN** `notices` and `notices_sent` SHALL be listed and `notify`, `notice_reply` and `notice_withdraw` SHALL NOT

#### Scenario: Documentation-only key

- **WHEN** a limited key with no permission lists the MCP's tools
- **THEN** only `repositories`, `index`, `search`, `read`, `entity`, `skills` and `skill` SHALL be listed

### Requirement: Permissions on the API procedures

A request authenticated with a limited key SHALL be refused as `FORBIDDEN` by every `v1` procedure it could otherwise call, unless the procedure reads the documentation or declares a permission the key holds. A procedure reserved to admins SHALL require `admin`. A procedure that declares no permission and doesn't read the documentation SHALL be refused to every limited key. Unlimited keys and browser sessions SHALL be unaffected.

#### Scenario: Sending a notice over REST without permission

- **WHEN** a limited key without `notices:send` calls `v1.notice.send` over `/api` or `/rpc`
- **THEN** the system SHALL reject it as `FORBIDDEN`

#### Scenario: Admin's key without admin permission

- **WHEN** an admin's limited key without `admin` calls an admin-only procedure
- **THEN** the system SHALL reject it as `FORBIDDEN`

#### Scenario: Reading documentation with a limited key

- **WHEN** any limited key reads a page through `v1.docs` or the Markdown routes
- **THEN** the system SHALL serve it, within the key's organization scope

### Requirement: Keys can't manage keys through the auth endpoints

A request carrying an `x-api-key` header SHALL be refused by Better Auth's own API-key endpoints (creating, reading, listing, updating and deleting keys), so a key can't create another key or change its own scope.

#### Scenario: Limited key tries to create a key

- **WHEN** a request with a limited key's `x-api-key` header calls Better Auth's create API-key endpoint
- **THEN** the system SHALL refuse it and create no key

#### Scenario: Key tries to widen itself

- **WHEN** a request with a key's `x-api-key` header calls Better Auth's update API-key endpoint on that key
- **THEN** the system SHALL refuse it and leave the key's scope unchanged

### Requirement: Scope on the profile page

The profile's API-key page SHALL let the user choose a key's scope when creating it, defaulting to an unlimited key, and change it later; it SHALL offer only the organizations the user belongs to and SHALL show `mcp:configure` and `admin` only to admins. The list SHALL mark limited keys and say, for each, which organizations and permissions it has. Every text SHALL be in Spanish.

#### Scenario: Creating a limited key

- **WHEN** a user creates a key choosing organization A, no personal resources and only `content:edit`
- **THEN** the created key SHALL be limited to A, without personal resources, with only that permission, and the list SHALL mark it as limited

#### Scenario: Changing a key's scope

- **WHEN** a user changes an existing key's permissions from the page
- **THEN** the key SHALL keep its value and expiry and the next request with it SHALL use the new scope
