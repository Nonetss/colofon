import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import {
  LIVE_TOPICS,
  liveTopicKeys,
} from "@/features/app-shell/authenticated/model/live-topics"
import { client } from "@/lib/orpc/client"
import { keepConnected } from "@/lib/orpc/event-stream"

/**
 * Follows the user's live change stream while mounted, refreshing the reads
 * of every topic it names. The first `subscribed` refreshes nothing, since
 * the page has just loaded its data; one after a reconnection refreshes
 * every topic, since events aren't replayed. Mounted once per page, by the
 * navigation bar, which persists across the app's navigations.
 */
export function useLiveUpdates(): void {
  const queryClient = useQueryClient()

  useEffect(() => {
    const controller = new AbortController()
    let connectedBefore = false

    const refresh = (keys: ReturnType<typeof liveTopicKeys>) =>
      Promise.all(
        keys.map((queryKey) => queryClient.invalidateQueries({ queryKey }))
      )

    keepConnected(controller.signal, async (connected) => {
      const events = await client.v1.live.watch(undefined, {
        signal: controller.signal,
        context: { read: true },
      })
      for await (const event of events) {
        if (event.type === "subscribed") {
          connected()
          if (connectedBefore) await refresh(liveTopicKeys(LIVE_TOPICS))
          connectedBefore = true
          continue
        }
        await refresh(liveTopicKeys(event.topics))
      }
      return "reconnect"
    }).catch(() => {
      // A permanent error (the session is gone) ends following; the page's
      // own reads report it.
    })

    return () => controller.abort()
  }, [queryClient])
}
