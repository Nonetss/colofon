import { useQuery } from "@tanstack/react-query"
import { authClient, unwrapAuth } from "@/lib/auth/client"
import { adminUserKeys } from "@/lib/query/admin-user-keys"

interface UserCountFilter {
  filterField: string
  filterValue: string | boolean
}

/** One user is enough: only the answer's `total` is read. */
function listOneUser(filter: UserCountFilter | undefined) {
  if (filter === undefined) {
    return authClient.admin.listUsers({ query: { limit: 1 } })
  }
  return authClient.admin.listUsers({
    query: {
      limit: 1,
      filterField: filter.filterField,
      filterValue: filter.filterValue,
      filterOperator: "eq",
    },
  })
}

async function countUsers(filter?: UserCountFilter) {
  const data = await unwrapAuth(listOneUser(filter))
  return data.total
}

export function useAdminStats() {
  return useQuery({
    queryKey: adminUserKeys.stats(),
    queryFn: async () => {
      const [total, admins, banned] = await Promise.all([
        countUsers(),
        countUsers({ filterField: "role", filterValue: "admin" }),
        countUsers({ filterField: "banned", filterValue: true }),
      ])
      return { total, admins, banned }
    },
  })
}
