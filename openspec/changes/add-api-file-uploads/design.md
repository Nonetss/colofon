## Context

The MCP speaks JSON-RPC, so a file in a tool argument would go through the model's context as base64. The agent has a shell and the file; Colofón has the key.

## Decisions

- **Two steps.** `api_upload` authenticates as any tool and returns a ticket; the bytes go over plain HTTP to `/mcp/upload`.
- **The ticket is a header (`x-upload-ticket`), not part of the URL.** The request logger records paths, and so do proxies in front of the platform.
- **The platform doesn't build the body.** The client (`curl -F`, `curl -T`) writes it and the platform forwards the bytes with their `content-type`. Any field names, several files, text fields and raw bodies work with no code per API. The platform therefore doesn't check multipart fields; the API does.
- **Spool to a temporary file, not stream through.** The size limit applies before anything reaches the API, the request carries its `content-length`, and nothing is held in memory.
- **Tickets live in memory** (hashed, on `globalThis` for `bun --hot`): the backend is single-instance, they last 5 minutes, and a restart only means asking again. No table, no migration.
- **Checked twice.** The API is resolved again at upload time, so a share, `allowWrite`, read tags or key changed in between apply. The ticket also holds the API's id, so another API saved under the same name can't take it.

## Limits

100 MB per upload, a 4-minute budget for the API (the route lets the connection sit idle 255 s, Bun's maximum), 20 pending tickets per user. They are constants, not env vars.
