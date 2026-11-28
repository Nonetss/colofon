## Context

`v1.mcpServer.config` and `saveConfig` use `adminSessionProcedure`, so an API key gets `FORBIDDEN`; that was deliberate and stays. The MCP authenticates by API key, and `mcp_tools` and `mcp_call` already reach the backend through an executor bound to the caller (`HostedMcpAccess`), with no REST twin. `config.ts` parses and writes the JSON.

## Goals / Non-Goals

**Goals:** an admin's agent reads and saves the configuration exactly as the editor does.

**Non-Goals:** approval by a person, a per-key permission, filling `env` from the user's secrets, sharing or restarting from the MCP, editing one server without sending the whole JSON.

## Decisions

### Tools with no procedure

The two tools go through the executor, like `mcp_call`. Calling the procedures as the caller would mean opening them to API keys, which would also expose them over REST and in `/scalar`.

The read and save logic of the handler moves to `v1/mcp-server/store.ts`, taking a user id. The handler and the executor both call it, so validation, the one-transaction replace and the stop of removed servers are the same.

### Admins only, checked twice

`server.ts` registers the tools when the feature is on and the caller's role is `admin`. The executor checks the role again before reading or writing.

### Any admin key

No per-key permission. The alternative (a flag on the API key) was offered and declined as more than needed.

### Masked `env`

`mcp_config` returns every `env` value as `***`. On save, `***` for a variable of a server that already exists under that name keeps the stored value; `***` with nothing stored is refused, naming the server and the variable. The web editor keeps showing real values. Without this, every read would put the tokens in the agent's conversation.

It prevents accidental exposure, not a hostile agent: whoever can change a command can make it print its own environment.

### Replace everything, as the editor does

`mcp_save_config` takes the whole JSON. Its description tells the agent to call `mcp_config` first and keep what it doesn't mean to remove. Its answer lists the servers added, changed and removed, so a mistake is visible at once.

### Logged

Each save is logged with the caller, the API key and the names of the servers added, changed and removed, never with arguments or `env`.

## Risks / Trade-offs

- [A stolen admin key, or instructions slipped into a text the agent reads, can run commands on the runner and take the tokens of the installed servers] → Accepted. Keys can be revoked, saves are logged, and the tool is annotated destructive so clients can ask before running it.
- [An agent drops servers by sending a partial JSON] → The answer names what was removed; their shares are lost and must be set again.
- [An editor left open with a draft overwrites what the agent saved] → Same as two browser tabs; not handled.
