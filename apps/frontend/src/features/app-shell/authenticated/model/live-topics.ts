import type { LiveTopic } from "@nonete/api/v1/live/output"
import type { QueryKey } from "@tanstack/react-query"
import { orpc } from "@/lib/orpc/client"

/**
 * The reads each live topic refreshes, as oRPC key prefixes: every read of a
 * page that shows something of that topic.
 */
const TOPIC_KEYS = {
  notices: () => [orpc.v1.notice.key()],
  ssh: () => [
    orpc.v1.sshServer.key(),
    orpc.v1.sshGroup.key(),
    orpc.v1.sshCredential.key(),
  ],
  apis: () => [orpc.v1.openApi.key()],
  secrets: () => [orpc.v1.secret.key()],
  repositories: () => [
    orpc.v1.content.listMyRepositories.key(),
    orpc.v1.content.listSharedRepositories.key(),
    orpc.v1.content.listMyContentFolders.key(),
    orpc.v1.content.listSharedContentFolders.key(),
    orpc.v1.content.listMyBranches.key(),
    orpc.v1.docs.key(),
  ],
  "mcp-servers": () => [orpc.v1.mcpServer.key()],
  organizations: () => [orpc.v1.myOrganization.key()],
} satisfies Record<LiveTopic, () => QueryKey[]>

/** Every live topic, for a reconnection, which may have missed any. */
export const LIVE_TOPICS = Object.keys(TOPIC_KEYS).filter(
  (topic): topic is LiveTopic => topic in TOPIC_KEYS
)

/** The key prefixes to invalidate for `topics`. */
export function liveTopicKeys(topics: readonly LiveTopic[]): QueryKey[] {
  const keys: QueryKey[] = []
  for (const topic of new Set(topics)) keys.push(...TOPIC_KEYS[topic]())
  return keys
}
