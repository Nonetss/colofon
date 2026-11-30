import { eventIterator } from "@orpc/server"
import { z } from "zod"

/** What changed for a user, named by the pages that show it. */
const liveTopic = z
  .enum([
    "notices",
    "ssh",
    "apis",
    "secrets",
    "repositories",
    "mcp-servers",
    "organizations",
  ])
  .describe(
    "`notices`: sent and received notices; `ssh`: SSH servers, groups and credentials; `apis`: registered APIs; `secrets`; `repositories`: the user's and the shared repositories; `mcp-servers`: hosted MCP servers; `organizations`: the user's organizations, members and invitations"
  )

/** One event of `watch`. */
const watchEvent = z.discriminatedUnion("type", [
  z
    .object({ type: z.literal("subscribed") })
    .describe(
      "Sent once the stream is listening. Refetch what the page shows: anything that changed before this point is not replayed"
    ),
  z
    .object({ type: z.literal("changed"), topics: z.array(liveTopic).min(1) })
    .describe("Something the caller can see changed in each of these topics"),
])

export const liveOutput = {
  topic: liveTopic,
  watchEvent,
  watch: eventIterator(watchEvent),
}

export type LiveTopic = z.infer<typeof liveTopic>
