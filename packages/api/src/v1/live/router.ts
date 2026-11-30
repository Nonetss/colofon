import { openapi } from "@orpc/openapi"
import { sessionProcedure } from "#index"
import { liveHandler } from "#v1/live/handler"
import { liveOutput } from "#v1/live/output"

export const liveRouter = {
  watch: sessionProcedure
    .meta(
      openapi({
        summary: "Watch what changes for the caller",
        description:
          "Opens an event stream for the signed-in user, from the browser. Sends `subscribed` once listening, then `changed` with the topics that changed for the user each time a notice, a resource they can see (their own or shared with one of their organizations) or one of their organizations changes, from the browser, an agent or a sync. Events carry no data and are not replayed: refetch what the page shows on `subscribed` and on each `changed`.",
        tags: ["Live"],
        method: "GET",
      })
    )
    .output(liveOutput.watch)
    .handler(({ context, signal }) => liveHandler.watch({ context, signal })),
}
