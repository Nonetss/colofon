## MODIFIED Requirements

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

## ADDED Requirements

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
