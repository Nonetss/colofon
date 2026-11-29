import { useQuery } from "@tanstack/react-query"
import { orpc } from "@/lib/orpc/client"

/** The content repositories the platform hosts, ordered by name. */
export const useHostedRepositoriesList = () =>
  useQuery(
    orpc.v1.content.listRepositories.queryOptions({
      select: (repositories) =>
        repositories.filter((repository) => repository.hosted),
    })
  )
