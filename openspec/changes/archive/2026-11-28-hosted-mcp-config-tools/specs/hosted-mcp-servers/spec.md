## MODIFIED Requirements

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

## ADDED Requirements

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
