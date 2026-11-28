## Context

See proposal.md. The section's data comes from `v1.mcpServer.list` (refreshed every 5 s) and `v1.mcpServer.config`; agents read a server's tools through `mcp_tools`, which runs `createHostedExecutor` and has no procedure, so a shared server's tools never reach REST through an API key.

## Goals / Non-Goals

**Goals:** a readable table and a detail sheet with the tools, following the profile's organization section (`DataTableView`, `RowActions`, a `Sheet`).

**Non-Goals:** calling a tool from the profile; showing the arguments or environment outside the configuration sheet; any runner change.

## Decisions

- **A procedure for the owner only.** `v1.mcpServer.tools` is an `adminSessionProcedure` over the caller's own servers (`findOwned`), so it adds no API-key path and no access to shared servers; the executor stays the only way for agents. It maps `RunnerFailure`: `UNREACHABLE` to `SERVICE_UNAVAILABLE`, `TIMEOUT` to `GATEWAY_TIMEOUT`, the rest to `BAD_GATEWAY`.
- **Hints flattened.** The runner relays the tool's `annotations` as declared; the procedure returns `hints` with booleans or null, so the UI never reads an untyped record.
- **The sheet reads the server from the list.** It finds the server by id in the list query, so its state keeps refreshing; its tools query has no retries, as each try can wait for a start of up to 120 s. Restarting invalidates every `v1.mcpServer` read, so with the sheet open the tools are read again and the server starts at once.

## Risks / Trade-offs

- Opening a stopped server's sheet starts it. That is the point of showing its tools, and it stops again after 15 idle minutes.
