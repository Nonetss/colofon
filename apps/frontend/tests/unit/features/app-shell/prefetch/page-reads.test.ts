import { describe, expect, spyOn, test } from "bun:test"
import { QueryClient } from "@tanstack/react-query"
import { prefetchPageReads } from "@/features/app-shell/prefetch/model/page-reads"
import { orpc } from "@/lib/orpc/client"
import { conversationsQuery } from "@/lib/query/conversations-query"

/** The keys of what `path` asks for. */
function keysOf(path: string): unknown[] {
  const queryClient = new QueryClient()
  const plain = spyOn(queryClient, "prefetchQuery").mockResolvedValue()
  const infinite = spyOn(
    queryClient,
    "prefetchInfiniteQuery"
  ).mockResolvedValue()
  prefetchPageReads(queryClient, path)
  const calls = [...plain.mock.calls, ...infinite.mock.calls]
  return calls.map(([options]) => options.queryKey)
}

describe("prefetchPageReads", () => {
  test("a page asks for every list it opens with", () => {
    expect(keysOf("/me/ssh")).toEqual([
      orpc.v1.sshServer.list.queryKey(),
      orpc.v1.sshGroup.list.queryKey(),
      orpc.v1.sshCredential.list.queryKey(),
    ])
  })

  test("a paged page asks for its first page, as its hook does", () => {
    expect(keysOf("/me/avisos")).toEqual([conversationsQuery().queryKey])
  })

  test("a trailing slash is the same page", () => {
    expect(keysOf("/me/apis/")).toEqual([orpc.v1.openApi.list.queryKey()])
  })

  test("pages showing the same list ask for the same one", () => {
    expect(keysOf("/admin/git")).toEqual(keysOf("/admin/content"))
    expect(keysOf("/admin/api-keys")).toEqual(keysOf("/me/api-keys"))
  })

  test.each(["/", "/me", "/me/skills", "/admin/users", "/me/apis/more"])(
    "%p asks for nothing",
    (path) => {
      expect(keysOf(path)).toEqual([])
    }
  )
})
