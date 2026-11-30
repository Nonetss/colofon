import { openapi } from "@orpc/openapi"
import {
  cronMeta,
  cronProcedure,
  protectedProcedure,
  sessionProcedure,
} from "#index"
import { noticeHandler } from "#v1/notice/handler"
import { noticeInput } from "#v1/notice/input"
import { noticeOutput } from "#v1/notice/output"

const tags = ["Notices"]

export const noticeRouter = {
  send: protectedProcedure
    .meta(
      openapi({
        summary: "Send a notice",
        description:
          "Sends a short notice to members of one of the caller's organizations, named by email or name, or to every member, the caller left out either way. Each recipient's agents can receive it once until it expires. NOT_FOUND when the caller is not a member of the organization; BAD_REQUEST when the organization is ambiguous, a recipient matches no member or several, or no recipient is left. Accepts an API key, so an agent can send one.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(noticeInput.send)
    .output(noticeOutput.send)
    .handler(({ context, input }) => noticeHandler.send({ context, input })),

  take: protectedProcedure
    .meta(
      openapi({
        summary: "Take the caller's pending notices",
        description:
          "Returns the caller's notices not received yet and not expired, from organizations the caller and the sender still belong to, oldest first, and marks them received: each notice reaches each recipient once, whichever of their agents asks first. Accepts an API key.",
        tags,
        method: "POST",
      })
    )
    .output(noticeOutput.take)
    .handler(({ context }) => noticeHandler.take({ context })),

  listSent: sessionProcedure
    .meta(
      openapi({
        summary: "List the caller's sent notices",
        description:
          "Returns the notices the caller sent in the last 30 days, newest first, each with its recipients and when they received it. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(noticeInput.listSent)
    .output(noticeOutput.listSent)
    .handler(({ context, input }) =>
      noticeHandler.listSent({ context, input })
    ),

  listReceived: sessionProcedure
    .meta(
      openapi({
        summary: "List the caller's received notices",
        description:
          "Returns the notices addressed to the caller in the last 30 days, newest first, with when the caller's agents received each. Reading them does not mark them received. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(noticeInput.listReceived)
    .output(noticeOutput.listReceived)
    .handler(({ context, input }) =>
      noticeHandler.listReceived({ context, input })
    ),

  // The handler key `v1.notice.purge` is stored in cron_job: never rename it.
  purge: cronProcedure
    .meta(
      openapi({
        summary: "Purge old notices",
        description:
          "Deletes the notices sent more than 30 days ago, with their recipients. Run by the scheduler once a day.",
        tags,
        method: "POST",
      }),
      cronMeta({ schedule: "15 4 * * *", name: "Purgar avisos antiguos" })
    )
    .output(noticeOutput.purge)
    .handler(() => noticeHandler.purge()),
}
