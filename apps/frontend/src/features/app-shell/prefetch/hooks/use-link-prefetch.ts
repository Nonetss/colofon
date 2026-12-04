import { useEffect } from "react"
import { prefetchPageReads } from "@/features/app-shell/prefetch/model/page-reads"
import { watchLinkIntent } from "@/lib/navigation/link-intent"
import { getQueryClient } from "@/lib/query/query-client"

/** Asks for a page's data as soon as someone is about to open it. */
export function useLinkPrefetch() {
  useEffect(
    () => watchLinkIntent((path) => prefetchPageReads(getQueryClient(), path)),
    []
  )
}
