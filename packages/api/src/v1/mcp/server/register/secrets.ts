import type { McpServer } from "@modelcontextprotocol/server"
import { annotations, requestAnnotations } from "#v1/mcp/server/annotations"
import type { McpScope } from "#v1/mcp/server/server"
import {
  requestInput,
  requestTool,
  secretsOutput,
  secretsTool,
} from "#v1/mcp/tools/secrets"

// The secrets tools: list the caller's secrets and call an HTTP API with
// them.

/** `secrets` and `request`, on a server whose secrets feature is on. */
export function registerSecretTools(server: McpServer, scope: McpScope): void {
  server.registerTool(
    "secrets",
    {
      title: "Secrets",
      description:
        "List the user's secrets, then those other users share with them through an organization: each one's name, description, field placeholders ({{<secret>.<field>}}, or {{<organization>/<secret>.<field>}} for a shared one), the origins it may be sent to, whether it allows write methods and where its placeholders may go. Never their values. Call it before request.",
      outputSchema: secretsOutput,
      annotations,
    },
    () => secretsTool(scope)
  )

  server.registerTool(
    "request",
    {
      title: "HTTP request with secrets",
      description: [
        "Send one HTTP request to a service with the user's secrets, without seeing them. Write the request as the service's documentation describes it, putting placeholders where the credentials go; the platform fills them in, sends the request and returns the status, headers and body.",
        "Placeholders: {{<secret>.<field>}} is the value, where <secret> is the name of one of the user's secrets or <organization>/<name> for one shared with them, as secrets lists it; {{basic(<secret>.<user>, <secret>.<password>)}} is the Base64 of user:password for an Authorization: Basic header; {{base64(<secret>.<field>)}} and {{urlencode(<secret>.<field>)}} encode one value. Any other {{...}} is sent as written.",
        "Rules: the request must use at least one secret; the URL's origin must be one every secret used allows; placeholders go in header values always, and in the URL or body only if the secret allows it; POST, PUT, PATCH and DELETE need secrets that allow writing. A refused request sends nothing and the error says why.",
        "Redirects are not followed (a 3xx comes back with its location). The request times out after 30 s. Every value used is masked in the response as [secret:<secret>.<field>] (values shorter than 4 characters are not masked). Text bodies are cut at 1 MB; other bodies are described by type and size.",
      ].join(" "),
      inputSchema: requestInput,
      annotations: requestAnnotations,
    },
    (input) => requestTool({ ...scope, input })
  )
}
