## MODIFIED Requirements

### Requirement: Profile section

The profile SHALL have a section "Servidores MCP" at `/me/mcp`, listed in the profile's navigation and in the surface search only for users with the `admin` role. A user without it who opens `/me/mcp` SHALL be redirected to `/me`. The section SHALL show:

- a table of the admin's servers with their name and command, state, tool count and the organizations each is shared with, with row actions to see its tools, change its shares and restart it; a stopped server's state SHALL say that it starts on its next use;
- an action in the page header that opens the configuration in a JSON editor in a sheet, saved explicitly, that shows the refusal message of a failed save next to it and closes once a save goes through, starting with an empty `{"mcpServers": {}}` when the admin has none; with no servers, the empty state SHALL offer the same action;
- for the server the admin opens, a detail sheet with its state (with the reason it failed and when it started), its command, its shares, the share and restart actions, the tools it declares and its last stderr lines, presented as the process's output.

All copy SHALL be in Spanish.

#### Scenario: Admin opens the section

- **WHEN** an admin with `tickets` installed opens `/me/mcp`
- **THEN** they SHALL see a table row for `tickets` with its state, and the configuration action SHALL show the JSON with `tickets` in it

#### Scenario: Opening a server

- **WHEN** the admin opens `tickets` from the table
- **THEN** a sheet SHALL show its state, its command and its tools, among them `list_tickets` with its arguments

#### Scenario: Not an admin

- **WHEN** a user without the `admin` role looks at the profile's navigation
- **THEN** "Servidores MCP" SHALL NOT be listed, and opening `/me/mcp` SHALL redirect to `/me`

## ADDED Requirements

### Requirement: Own server's tools in the profile

The platform SHALL let an admin, from a browser session, list the tools one of their own servers declares, starting its process when it isn't running: for each tool its name, title, description, input schema and the behaviour hints it declares (read-only, destructive, idempotent, open-world), each unknown when the server doesn't declare it. A request with an API key SHALL be refused, and another user's server SHALL read as not found. When the runner doesn't answer the request SHALL fail as unavailable, when the server fails to start or answers wrongly as a bad gateway, and when it doesn't answer in time as a gateway timeout, each with a message in Spanish.

#### Scenario: Listing the tools of an own server

- **WHEN** an admin asks for the tools of `tickets`, which declares `list_tickets` as read-only
- **THEN** the answer SHALL hold `list_tickets` with its input schema, read-only true and the hints it doesn't declare unknown

#### Scenario: With an API key

- **WHEN** a request for `tickets`'s tools comes with the admin's API key
- **THEN** it SHALL be refused as forbidden and the runner SHALL NOT be asked

#### Scenario: Server that fails to start

- **WHEN** the admin asks for the tools of a server whose process exits during startup
- **THEN** the request SHALL fail as a bad gateway
