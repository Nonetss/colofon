# mcp-runner Specification

## Purpose
The internal service that runs the hosted MCP servers' processes for the backend: it starts each one on demand from the configuration the backend sends, reuses and stops it, and relays tool listings and calls to it.

## Requirements

### Requirement: Internal API

The runner SHALL serve an HTTP API on port `3100`, reachable only on the stack's private network: no compose file SHALL publish its port and the gateway SHALL NOT route to it. Every endpoint except `GET /health` SHALL require `Authorization: Bearer <token>` with the runner's token, and SHALL answer status 401 without it or with another one. A runner started without a token SHALL still serve `GET /health` and SHALL answer 401 to everything else. `GET /health` SHALL answer `ok` without credentials. The runner SHALL NOT read the database: every request about a server SHALL carry that server's id and its configuration (`command`, `args`, `env` and a revision that changes whenever any of them does). The API SHALL let the backend:

- list a server's tools;
- call one of a server's tools with its arguments;
- read the state of a list of servers;
- stop a server.

#### Scenario: Wrong token

- **WHEN** a request to list a server's tools carries another bearer token
- **THEN** the runner SHALL answer 401 and SHALL NOT start any process

#### Scenario: Health without credentials

- **WHEN** compose's healthcheck requests `GET /health`
- **THEN** the runner SHALL answer `ok`

### Requirement: One process per server, started on demand

The runner SHALL keep at most one process per server id. A request to list tools of, or call, a server with no process SHALL start it, connect to it over stdio with the MCP protocol and wait for its initialization before answering. Requests for a server whose process is starting SHALL wait for that start instead of starting another. A request whose revision differs from the running process's SHALL stop that process and start a new one with the new configuration. Concurrent calls to the same server SHALL share its process.

#### Scenario: First call starts the server

- **WHEN** the backend asks for `tickets`'s tools and `tickets` has no process
- **THEN** the runner SHALL start `uvx` with `tickets`'s arguments, initialize it and answer with its tools

#### Scenario: Two requests during a start

- **WHEN** two calls for `tickets` arrive while its process is starting
- **THEN** only one process SHALL be started and both calls SHALL be answered by it

#### Scenario: Configuration changed

- **WHEN** a call for `tickets` arrives with a revision other than the running process's
- **THEN** the old process SHALL be stopped and the call SHALL be answered by a new one started with the new configuration

### Requirement: Process environment and folders

Each process SHALL run with the server's `env` plus only the variables it needs to find its tools and caches (`PATH`, `HOME`, and the `uv` and `npm` cache locations), never with the runner's own token or any other variable of the runner. Each server SHALL have its own working folder, used as its current directory and its `HOME`, that persists across process restarts and runner restarts. The `uv` and `npm` caches and the Python interpreters `uv` downloads SHALL persist across runner restarts, so a server's packages are downloaded once. The runner image SHALL provide `uv`/`uvx`, `node`/`npx`/`npm`, `git` and CA certificates.

#### Scenario: Token not leaked

- **WHEN** a hosted server prints its environment
- **THEN** it SHALL show its own `env` and SHALL NOT show the runner's token

#### Scenario: Files kept

- **WHEN** a server writes a file into its current directory and its process is later restarted
- **THEN** the file SHALL still be there

### Requirement: Idle stop and explicit stop

A process that has served no request for 15 minutes SHALL be stopped. A stop request SHALL stop the server's process at once; a call in flight SHALL then fail. Stopping SHALL close its stdin and, if it hasn't exited after 5 seconds, kill it. When the runner shuts down it SHALL stop every process.

#### Scenario: Idle server

- **WHEN** `tickets` has not been used for 15 minutes
- **THEN** its process SHALL be stopped and its state SHALL be `stopped`

### Requirement: Timeouts

Starting a process up to its initialization SHALL time out after 120 seconds, so a first `uvx` or `npx` download can finish. A tool call SHALL time out after 120 seconds and a tool listing after 30 seconds. A timed-out start SHALL leave the server `failed` and kill its process. A timed-out call or listing SHALL answer with an error saying it timed out and SHALL keep the process.

#### Scenario: Slow call

- **WHEN** a tool call gets no answer within 120 seconds
- **THEN** the runner SHALL answer with a timeout error and the process SHALL keep running

### Requirement: Failures and stderr

The runner SHALL keep, per server, the last 100 lines its process wrote to stderr, across restarts until the next start. A process that exits by itself SHALL leave the server `failed` with its exit code or signal, and the next request SHALL start it again. Every error the runner answers SHALL name the server and the reason, and SHALL NOT include the server's `env` values.

#### Scenario: Crash then retry

- **WHEN** `tickets`'s process crashes and a new call arrives
- **THEN** the state SHALL have been `failed` with the exit code, and the new call SHALL start a new process

### Requirement: Results relayed unchanged

A tool listing SHALL return each tool as the server declared it (name, description, input schema, output schema and annotations). A tool call SHALL return the server's result unchanged: its content blocks, its structured content and its error flag. A call for a tool the server doesn't list SHALL answer with an error naming the tool.

#### Scenario: Image content

- **WHEN** a server's tool answers with an image content block
- **THEN** the runner SHALL return that block unchanged
