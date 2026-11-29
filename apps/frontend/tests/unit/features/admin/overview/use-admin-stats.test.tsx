import { afterAll, afterEach, describe, expect, mock, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { useAdminStats } from "@/features/admin/overview/hooks/use-admin-stats"
import * as authModule from "@/lib/auth/client"

// The client keeps the `fetch` it was created with, so the request can't be
// watched there: the module is swapped, and put back for the other files.
const { authClient, unwrapAuth } = authModule

const listUsers = mock(async (_: { query: Record<string, unknown> }) => ({
  data: { users: [], total: listUsers.mock.calls.length },
  error: null,
}))

mock.module("@/lib/auth/client", () => ({
  authClient: { admin: { listUsers } },
  unwrapAuth,
}))

afterEach(() => {
  cleanup()
})

afterAll(() => {
  mock.module("@/lib/auth/client", () => ({ authClient, unwrapAuth }))
})

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient()
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

describe("useAdminStats", () => {
  test("counts everyone, then the admins and the banned by their field", async () => {
    const { result } = renderHook(() => useAdminStats(), { wrapper })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))

    expect(listUsers.mock.calls.map(([input]) => input)).toStrictEqual([
      { query: { limit: 1 } },
      {
        query: {
          limit: 1,
          filterField: "role",
          filterValue: "admin",
          filterOperator: "eq",
        },
      },
      {
        query: {
          limit: 1,
          filterField: "banned",
          filterValue: true,
          filterOperator: "eq",
        },
      },
    ])
    expect(result.current.data).toEqual({ total: 1, admins: 2, banned: 3 })
  })
})
