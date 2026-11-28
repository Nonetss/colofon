import { afterEach, describe, expect, test } from "bun:test"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, renderHook } from "@testing-library/react"
import type { ReactNode } from "react"
import { useSurfaceSearchRecords } from "@/features/app-shell/authenticated/hooks/use-surface-search-records"
import type { DocsSearchAnswer } from "@/features/app-shell/authenticated/model/doc-search-entries"
import { surfaceSearchSources } from "@/features/app-shell/authenticated/model/surface-search-sources"

afterEach(() => {
  cleanup()
})

// Closed dialog: nothing is asked, so the hook reads what the cache holds.
const options = {
  isAdmin: false,
  enabled: false,
  settledSearch: "dns",
  scope: undefined,
}

function answer(results: DocsSearchAnswer["results"]): DocsSearchAnswer {
  return { allRepositories: false, partial: false, entities: [], results }
}

const found: DocsSearchAnswer["results"][number] = {
  repository: { slug: "a", name: "A" },
  path: "red/dns",
  href: "/a/red/dns",
  title: "DNS",
  description: "Los nombres",
  trail: ["Red"],
  terms: ["dns"],
  excerpt: null,
  sections: [],
  missing: [],
}

function records(cached: DocsSearchAnswer | undefined) {
  const client = new QueryClient()
  if (cached !== undefined) {
    const { queryKey } = surfaceSearchSources["doc-pages"].queryOptions({
      enabled: false,
      search: "dns",
      scope: undefined,
    })
    client.setQueryData(queryKey, cached)
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useSurfaceSearchRecords(options), { wrapper }).result
    .current
}

describe("useSurfaceSearchRecords", () => {
  test("a source that has not answered yields no group", () => {
    expect(records(undefined)).toEqual([])
  })

  test("a source that found nothing yields no group", () => {
    expect(records(answer([]))).toEqual([])
  })

  test("a source's records come as one group under its heading", () => {
    const groups = records(answer([found]))

    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({
      label: "Documentación",
      items: [
        {
          href: "/a/red/dns",
          label: "DNS",
          description: "Los nombres",
          section: "Documentación",
          trail: ["Red"],
        },
      ],
    })
  })
})
