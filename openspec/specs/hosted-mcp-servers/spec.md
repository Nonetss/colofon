# hosted-mcp-servers Specification

## Purpose
Lets admins install local (stdio) MCP servers in Colofón with a VS Code-style JSON, share them with their organizations, and lets every agent connected to Colofón's MCP list and call the hosted servers its user can use, without installing them locally.

## Requirements

### Requirement: Feature switch

The hosted MCP servers SHALL be on only when the backend has both the runner's address and the runner's token configured. While either is missing, the `v1.mcpServer` procedures SHALL answer `SERVICE_UNAVAILABLE`, except the one that reports whether the feature is on, the MCP SHALL NOT list `mcp_servers`, `mcp_tools` or `mcp_call`, and the profile section SHALL say that the runner is not configured instead of showing the editor.

#### Scenario: Runner not configured

- **WHEN** the backend runs without the runner's token and an admin opens `/me/mcp`
- **THEN** the page SHALL say that the MCP runner is not configured, and no editor SHALL be shown

#### Scenario: Tools hidden

- **WHEN** the runner is not configured and an agent lists Colofón's MCP tools
- **THEN** `mcp_servers`, `mcp_tools` and `mcp_call` SHALL NOT be among them

### Requirement: Installing servers as an admin

Only a user with the `admin` role SHALL be able to read and save their hosted MCP configuration: from a browser session through the API, or through the MCP's configuration tools. An API request with an API key SHALL be `FORBIDDEN`, and so SHALL a signed-in user without the `admin` role. Each admin SHALL have one configuration, a JSON object in the format of VS Code's or Cursor's MCP configuration: a top-level `mcpServers` or `servers` object (not both) whose keys are the server names and whose values have:

- `command`: a non-empty string (required);
- `args`: an array of strings (optional, default empty);
- `env`: an object of string values (optional, default empty), stored and shown to its owner as written, tokens included;
- `type`: optional, and when present only `"stdio"`.

Saving SHALL replace the admin's whole set of servers in one step: a new name creates a server, a name already present updates it and a name no longer present deletes it with its shares. A server whose `command`, `args` or `env` changes SHALL be restarted on its next use. Reading SHALL return the configuration under `mcpServers`, its servers in name order. A configuration that is not valid JSON, has neither or both top-level keys, has an entry with another `type`, a `url`, a key outside those four or a value of the wrong kind, or a name outside the name rules, SHALL be refused with `BAD_REQUEST` and a message in Spanish naming the server and the key at fault, and SHALL store nothing.

#### Scenario: Installing a server

- **WHEN** an admin saves `{"mcpServers": {"tickets": {"command": "uvx", "args": ["--from", "tickets-mcp==1.0.0", "tickets-mcp"], "env": {"TICKETS_URL": "https://tickets.example", "TICKETS_TOKEN": "abc"}}}}`
- **THEN** the admin SHALL have one server named `tickets` with that command, those arguments and that environment

#### Scenario: VS Code's key

- **WHEN** an admin saves a configuration under `servers` instead of `mcpServers`
- **THEN** it SHALL be accepted, and reading it back SHALL return the same servers under `mcpServers`

#### Scenario: Removing a server

- **WHEN** an admin with `tickets` and `git` saves a configuration with only `git`
- **THEN** `tickets` and its shares SHALL be deleted and `git` SHALL be kept

#### Scenario: Remote server refused

- **WHEN** an admin saves an entry `{"type": "http", "url": "https://mcp.example/mcp"}`
- **THEN** the save SHALL be refused with `BAD_REQUEST` and a message saying only local servers (`command`) can be installed, and nothing SHALL change

#### Scenario: Not an admin

- **WHEN** a signed-in user without the `admin` role tries to save a configuration
- **THEN** the call SHALL be `FORBIDDEN` and nothing SHALL be stored

#### Scenario: API key

- **WHEN** an API request (REST or RPC) authenticated with an admin's API key tries to read or save the configuration
- **THEN** the call SHALL be `FORBIDDEN`

### Requirement: Server names and addresses

A server name SHALL be 1 to 64 characters of lowercase letters, digits, `-` and `_`, starting with a letter or a digit, and SHALL be unique among its owner's servers. An agent SHALL address a server by its name when it is the caller's own, and as `<organization slug>/<name>` when it is shared with the caller through that organization. Within one organization, the names of the servers shared with it SHALL be unique: sharing a server with an organization that already has another server of that name SHALL be refused with `CONFLICT`, and so SHALL renaming a shared server onto such a name.

#### Scenario: Two addresses

- **WHEN** admin A shares `tickets` with the organization `equipo-docs`
- **THEN** A's agent SHALL address it as `tickets` and the agent of another member of `equipo-docs` SHALL address it as `equipo-docs/tickets`

#### Scenario: Name taken in an organization

- **WHEN** `equipo-docs/tickets` exists and another admin shares their own `tickets` with `equipo-docs`
- **THEN** the share SHALL be refused with `CONFLICT`

### Requirement: Sharing a server with organizations

The owner of a server SHALL be able to choose, from a browser session, the organizations it is shared with, among those the owner is a member of. Choosing replaces the server's shares. A share SHALL count only while both the server's owner and the caller are members of its organization and the owner still has the `admin` role. Every member of an organization a server is shared with SHALL use it with the owner's configuration, environment included, through the same running process as the owner. A member SHALL never see the server's command, arguments or environment, in the screen or in any tool text.

#### Scenario: A member uses a shared server

- **WHEN** `tickets` is shared with `equipo-docs` and a member of `equipo-docs` without the `admin` role calls `mcp_call` on `equipo-docs/tickets`
- **THEN** the call SHALL run on the owner's `tickets` process, with the owner's `TICKETS_TOKEN`

#### Scenario: Owner leaves the organization

- **WHEN** the owner of `tickets` stops being a member of `equipo-docs`
- **THEN** `equipo-docs/tickets` SHALL no longer be listed or callable by its members

#### Scenario: Owner no longer an admin

- **WHEN** the owner of `tickets` loses the `admin` role
- **THEN** neither the former owner nor the members of the organizations it is shared with SHALL be able to list or call `tickets`

#### Scenario: Not one of the owner's organizations

- **WHEN** an admin tries to share a server with an organization they don't belong to
- **THEN** that organization SHALL NOT be stored among the server's shares

### Requirement: Server state

For each of the caller's servers the platform SHALL report its state as the runner sees it: `stopped` (no process), `starting`, `running` (with the time it started and the number of tools it lists once started) or `failed` (with the reason), plus the last lines the process wrote to stderr. The owner SHALL be able to restart a server, which stops its process; the next use starts it again. When the runner can't be reached, every server's state SHALL be reported as unknown, with a message saying that the runner is not responding, and the configuration SHALL still be readable and editable.

#### Scenario: Failing server

- **WHEN** `tickets`'s process exits during startup because `uvx` can't find the package
- **THEN** its state SHALL be `failed` and the stderr lines SHALL include `uvx`'s error

#### Scenario: Runner down

- **WHEN** the runner doesn't answer and an admin opens `/me/mcp`
- **THEN** the page SHALL show the configuration, and each server's state as unknown with a message saying that the runner is not responding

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

### Requirement: Servers tool

When the feature is on, Colofón's MCP SHALL serve an `mcp_servers` tool with no arguments that lists the hosted servers the caller can use: their own (when they are an admin) and those shared with them, each with its address, its owner's name, the organization it comes through (for a shared one) and its state. The text SHALL list one server per line and say to call `mcp_tools` with an address to see its tools. When there are none, the text SHALL say so. The result SHALL also carry the list as structured content. It SHALL be annotated read-only and idempotent.

#### Scenario: One own and one shared

- **WHEN** an admin has `git` and `equipo-docs/tickets` is shared with them, and their agent calls `mcp_servers`
- **THEN** the result SHALL list `git` and `equipo-docs/tickets`, the latter with its owner's name and the organization `equipo-docs`

### Requirement: Tools of a server

When the feature is on, Colofón's MCP SHALL serve an `mcp_tools` tool that takes a server address and returns the tools that server lists, starting its process when it is not running: for each tool its name, description, input schema and the annotations it declares. An address the caller can't use SHALL return a tool error saying the server doesn't exist or isn't shared with them. A server that fails to start or doesn't answer in time SHALL return a tool error with the reason and its last stderr lines. It SHALL be annotated read-only and idempotent.

#### Scenario: Listing a server's tools

- **WHEN** an agent calls `mcp_tools` with `equipo-docs/tickets` and the caller can use it
- **THEN** the result SHALL list `tickets`'s tools, among them `list_tickets` with its input schema

#### Scenario: Unknown server

- **WHEN** an agent calls `mcp_tools` with `nope`
- **THEN** the result SHALL be a tool error saying the server `nope` doesn't exist or isn't shared with the caller

### Requirement: Calling a tool of a server

When the feature is on, Colofón's MCP SHALL serve an `mcp_call` tool that takes a server address, a tool name and an arguments object (default empty), calls that tool on the server's process and returns its result as the server gave it: its content blocks, its structured content and whether it is an error. An address the caller can't use, a tool the server doesn't list, a server that fails to start, or a call that takes longer than the runner's call timeout SHALL return a tool error that says which. It SHALL be annotated not read-only, destructive, not idempotent and open-world. Each call SHALL be logged with the caller, the API key it came with, the server's address and owner, the tool, the outcome and the duration, never with its arguments or its result.

#### Scenario: Calling a tool

- **WHEN** an agent calls `mcp_call` with `equipo-docs/tickets`, `list_tickets` and `{}`
- **THEN** the result SHALL be what `tickets`'s `list_tickets` answered

#### Scenario: Upstream error kept

- **WHEN** the server answers the call with a result marked as an error
- **THEN** `mcp_call`'s result SHALL be marked as an error, with the server's content

#### Scenario: Timeout

- **WHEN** the server doesn't answer the call within the call timeout
- **THEN** the result SHALL be a tool error saying the call to that tool timed out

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

### Requirement: Configuration tools

When the feature is on, Colofón's MCP SHALL serve an admin two tools. `mcp_config` SHALL return the caller's configuration as the editor holds it, with every `env` value replaced by `***`. `mcp_save_config` SHALL take that JSON and save it with the same format, validation and effects as a save from the profile: it replaces every one of the caller's servers. In what it saves, a `***` value of a variable of a server that already exists under that name SHALL keep the stored value, and a `***` value with nothing stored for it SHALL be refused naming the server and the variable. A refused save SHALL return a tool error with the message and SHALL store nothing. A successful one SHALL say which servers were added, changed and removed. Neither tool SHALL share a server or change who it is shared with. Each save SHALL be logged with the caller, the API key and the names of those servers, never with their arguments or environment.

#### Scenario: Reading hides tokens

- **WHEN** an admin whose `tickets` has the variable `TICKETS_TOKEN` calls `mcp_config`
- **THEN** the JSON SHALL list `tickets` with `TICKETS_TOKEN` as `***`

#### Scenario: Adding a server keeps the others' tokens

- **WHEN** the agent saves what `mcp_config` returned with one more server in it
- **THEN** the new server SHALL be installed, `tickets` SHALL keep its stored token and the answer SHALL name only the new server as added

#### Scenario: Masked value with nothing stored

- **WHEN** the agent saves a new server with a variable set to `***`
- **THEN** the result SHALL be a tool error naming that server and variable, and nothing SHALL change

#### Scenario: Not an admin

- **WHEN** a user without the `admin` role lists the MCP's tools
- **THEN** `mcp_config` and `mcp_save_config` SHALL NOT be listed
