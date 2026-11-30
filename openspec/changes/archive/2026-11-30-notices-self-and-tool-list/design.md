## Context

`send` filters the sender out of the recipients. The MCP SDK (`@modelcontextprotocol/server` 2.3) registers `tools: { listChanged: true }` when the first tool is registered, unless the server's capabilities already set it (`getCapabilities().tools?.listChanged ?? true`).

## Decisions

- **`includeSelf`.** When set, the sender is kept, or added if missing, after resolving the recipients. The "no recipients but you" refusal then never applies. It changes nothing else: `about` still leaves the sender out, since a resource notice shown to its own author while working is noise.
- **No `listChanged`.** `new McpServer(..., { capabilities: { tools: { listChanged: false } } })`. The SDK keeps the explicit `false`. The test reads `client.getServerCapabilities()`.

## Risks / Trade-offs

- [A sender uses `includeSelf` and forgets it] → It only adds their own copy; others are unaffected.
