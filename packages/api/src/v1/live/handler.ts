import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { liveEventsSignal, subscribeLiveChanges } from "#v1/live/events"
import type { liveOutput } from "#v1/live/output"

export const liveHandler = {
  /**
   * Streams the changes published to the caller until they leave or the
   * backend shuts down. Subscribes before sending `subscribed`, so nothing
   * published after that event is missed; the client refetches on it to
   * cover what happened before.
   */
  async *watch({
    context,
    signal,
  }: {
    context: Context
    signal?: AbortSignal
  }): AsyncGenerator<z.infer<typeof liveOutput.watchEvent>> {
    const userId = context.user?.id
    if (!userId) throw errors.UNAUTHORIZED()

    const stop = liveEventsSignal(signal)
    if (stop.aborted) return
    const changes = subscribeLiveChanges(userId, stop)

    yield { type: "subscribed" }

    try {
      for await (const change of changes) {
        yield { type: "changed", topics: change.topics }
      }
    } catch (error) {
      // The subscription throws the abort reason: a client that left or a
      // shutdown ends the stream normally, not as a failure.
      if (stop.aborted) return
      throw error
    }
  },
}
