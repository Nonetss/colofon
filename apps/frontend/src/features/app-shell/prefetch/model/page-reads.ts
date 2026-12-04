import type { QueryClient } from "@tanstack/react-query"
import { orpc } from "@/lib/orpc/client"
import { conversationsQuery } from "@/lib/query/conversations-query"

type PageReads = (queryClient: QueryClient) => void

/**
 * What each page asks for as it opens, with the exact input of the page's own
 * hook: another input is another cache entry and the page would ask again.
 * Pages whose first read depends on the URL or a saved sort are left out.
 */
const pageReads = new Map<string, PageReads>([
  [
    "/me/repositories",
    (queryClient) => {
      void queryClient.prefetchQuery(
        orpc.v1.content.listMyRepositories.queryOptions()
      )
      void queryClient.prefetchQuery(
        orpc.v1.content.listSharedRepositories.queryOptions()
      )
      void queryClient.prefetchQuery(orpc.v1.gitCredential.list.queryOptions())
    },
  ],
  [
    "/me/organizations",
    (queryClient) => {
      void queryClient.prefetchQuery(orpc.v1.myOrganization.list.queryOptions())
    },
  ],
  [
    "/me/avisos",
    (queryClient) => {
      void queryClient.prefetchInfiniteQuery(conversationsQuery())
    },
  ],
  [
    "/me/secrets",
    (queryClient) => {
      void queryClient.prefetchQuery(orpc.v1.secret.list.queryOptions())
    },
  ],
  [
    "/me/ssh",
    (queryClient) => {
      void queryClient.prefetchQuery(orpc.v1.sshServer.list.queryOptions())
      void queryClient.prefetchQuery(orpc.v1.sshGroup.list.queryOptions())
      void queryClient.prefetchQuery(orpc.v1.sshCredential.list.queryOptions())
    },
  ],
  [
    "/me/apis",
    (queryClient) => {
      void queryClient.prefetchQuery(orpc.v1.openApi.list.queryOptions())
    },
  ],
  [
    "/me/mcp",
    (queryClient) => {
      void queryClient.prefetchQuery(orpc.v1.mcpServer.status.queryOptions())
      void queryClient.prefetchQuery(orpc.v1.mcpServer.list.queryOptions())
    },
  ],
  ["/me/api-keys", prefetchApiKeys],
  ["/admin/api-keys", prefetchApiKeys],
  ["/admin/content", prefetchPlatformRepositories],
  ["/admin/git", prefetchPlatformRepositories],
])

function prefetchApiKeys(queryClient: QueryClient) {
  void queryClient.prefetchQuery(orpc.v1.apiKey.list.queryOptions())
}

function prefetchPlatformRepositories(queryClient: QueryClient) {
  void queryClient.prefetchQuery(
    orpc.v1.content.listRepositories.queryOptions()
  )
}

/** Reads what `path` shows into the cache, unless it is already fresh there. */
export function prefetchPageReads(queryClient: QueryClient, path: string) {
  const reads = pageReads.get(path.replace(/\/+$/, ""))
  if (reads === undefined) return
  reads(queryClient)
}
