import { writeFileSync } from "node:fs"
import { type CallToolResult, McpServer } from "@modelcontextprotocol/server"
import { StdioServerTransport } from "@modelcontextprotocol/server/stdio"
import { z } from "zod"

// A stdio MCP server for the runner's tests, run as `bun fake-server.ts`.
// `FAKE_MODE=crash` exits with code 3 before answering anything.

if (process.env.FAKE_MODE === "crash") {
  process.stderr.write("fake server: crashing on purpose\n")
  process.exit(3)
}

process.stderr.write("fake server: started\n")

const server = new McpServer({ name: "fake", version: "1.0.0" })

function text(value: string): CallToolResult {
  return { content: [{ type: "text", text: value }] }
}

function image(): CallToolResult {
  return { content: [{ type: "image", data: "aGk=", mimeType: "image/png" }] }
}

server.registerTool("pid", { description: "The process id." }, () =>
  text(String(process.pid))
)

server.registerTool(
  "env",
  { description: "The environment's variable names." },
  () => text(JSON.stringify(process.env))
)

server.registerTool(
  "write",
  { description: "Writes a file into the current folder." },
  () => {
    writeFileSync("kept.txt", "kept")
    return text("written")
  }
)

server.registerTool("image", { description: "Answers with an image." }, () =>
  image()
)

server.registerTool(
  "fail",
  { description: "Answers with an error result." },
  () => ({ ...text("it failed"), isError: true })
)

server.registerTool(
  "sleep",
  {
    description: "Answers after some time.",
    inputSchema: z.object({ ms: z.number() }),
  },
  async ({ ms }) => {
    await new Promise((resolve) => setTimeout(resolve, ms))
    return text("slept")
  }
)

server.registerTool("exit", { description: "Exits with code 7." }, () => {
  process.stderr.write("fake server: exiting\n")
  setTimeout(() => process.exit(7), 10)
  return text("bye")
})

await server.connect(new StdioServerTransport())
