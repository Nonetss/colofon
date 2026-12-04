import type { McpServer } from "@modelcontextprotocol/server"
import {
  addRepositoryAnnotations,
  annotations,
  syncAnnotations,
  updateRepositoryAnnotations,
} from "#v1/mcp/server/annotations"
import type { McpScope } from "#v1/mcp/server/server"
import {
  addRepositoryInput,
  addRepositoryTool,
  myRepositoriesOutput,
  myRepositoriesTool,
  syncInput,
  syncTool,
  updateRepositoryInput,
  updateRepositoryTool,
} from "#v1/mcp/tools/content"

// The repository tools: the caller's own repositories, adding one and
// syncing one now.

/**
 * `my_repositories`, `add_repository`, `update_repository` and `sync`, on
 * every user's server.
 */
export function registerRepositoryTools(
  server: McpServer,
  scope: McpScope
): void {
  server.registerTool(
    "my_repositories",
    {
      title: "My repositories",
      description:
        "List the user's own repositories (slug, URL without credentials, ref, folder, the credential it clones with, how its last sync went and its address) and the git credentials the user saved, by host and username, never their tokens. Call it before add_repository to pick a credential, or after it to see whether the first sync worked.",
      outputSchema: myRepositoriesOutput,
      annotations,
    },
    () => myRepositoriesTool(scope)
  )

  server.registerTool(
    "add_repository",
    {
      title: "Add repository",
      description:
        "Add a git repository of the user's, readable only by them, and start its first sync without waiting for it. The URL is a public https one without credentials; for a private repository, pass as credential the username of a saved credential for that host (my_repositories lists them; tokens are saved only on the profile page). The slug names it on the site and can't change. A slug in use, an address that isn't allowed or an unknown credential is an error with the reason.",
      inputSchema: addRepositoryInput,
      annotations: addRepositoryAnnotations,
    },
    (input) => addRepositoryTool({ ...scope, input })
  )

  server.registerTool(
    "update_repository",
    {
      title: "Update repository",
      description:
        "Change one of the user's own repositories: its display name, git URL, ref, content folder or the saved credential it clones with, keeping what isn't sent. Only when the user asks. The slug can't change. A new URL, ref or credential starts a sync, and whoever the repository is shared with reads the new source. A repository the platform hosts has no URL or credential. my_repositories lists the repositories, their current values and the credentials.",
      inputSchema: updateRepositoryInput,
      annotations: updateRepositoryAnnotations,
    },
    (input) => updateRepositoryTool({ ...scope, input })
  )

  server.registerTool(
    "sync",
    {
      title: "Sync repository",
      description:
        "Fetch one content repository you can read from its git remote now and check out its ref, waiting until it's done, instead of waiting for the periodic sync (every five minutes). Use it after pushing to an external repository (a push to one the platform hosts already syncs it) or after add_repository. Returns the commit checked out; an unknown repository or a git failure is an error with the reason.",
      inputSchema: syncInput,
      annotations: syncAnnotations,
    },
    (input) => syncTool({ ...scope, input })
  )
}
