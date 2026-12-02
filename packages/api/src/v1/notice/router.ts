import { openapi } from "@orpc/openapi"
import {
  cronMeta,
  cronProcedure,
  keyAccess,
  protectedProcedure,
  sessionProcedure,
} from "#index"
import { noticeConversationsHandler } from "#v1/notice/conversations/handler"
import { noticeHandler } from "#v1/notice/handler"
import { noticeInput } from "#v1/notice/input"
import { noticeOutput } from "#v1/notice/output"

const tags = ["Notices"]

export const noticeRouter = {
  send: protectedProcedure
    .meta(
      keyAccess("notices:send"),
      openapi({
        summary: "Send a notice",
        description:
          "Sends a short notice to members of one of the caller's organizations, named by email or name, or to every member, the caller left out either way; or, with `resource`, to everyone who can use an SSH server or group, an API or a repository, across the organizations it is shared with. A notice has a level and may have a window (`startsAt`, `endsAt`), whose end is its expiry. Each recipient's agents can receive it once until it expires or is withdrawn. With `dryRun` it only validates and answers who would receive it, storing nothing. NOT_FOUND when the caller is not a member of the organization; BAD_REQUEST when the organization is ambiguous, a recipient matches no member or several, or no recipient is left. Accepts an API key, so an agent can send one.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(noticeInput.send)
    .output(noticeOutput.send)
    .handler(({ context, input }) => noticeHandler.send({ context, input })),

  withdraw: protectedProcedure
    .meta(
      keyAccess("notices:send"),
      openapi({
        summary: "Withdraw a sent notice",
        description:
          "Withdraws one of the caller's notices: recipients who haven't received it no longer will, and those who had get a withdrawal, with the optional reason or correction, delivered like a notice. Works after it expired too. NOT_FOUND when the notice isn't the caller's; CONFLICT when it is a withdrawal or already withdrawn. Accepts an API key.",
        tags,
        method: "POST",
      })
    )
    .input(noticeInput.withdraw)
    .output(noticeOutput.withdraw)
    .handler(({ context, input }) =>
      noticeHandler.withdraw({ context, input })
    ),

  reply: protectedProcedure
    .meta(
      keyAccess("notices:send"),
      openapi({
        summary: "Reply to a notice",
        description:
          "Sends a reply to a notice addressed to the caller: a notice to its sender alone, in the same organization, linked to it. NOT_FOUND when the notice wasn't addressed to the caller or the caller left its organization; CONFLICT when it is a withdrawal or its sender left the organization. Accepts an API key.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(noticeInput.reply)
    .output(noticeOutput.reply)
    .handler(({ context, input }) => noticeHandler.reply({ context, input })),

  about: protectedProcedure
    .meta(
      keyAccess("docs"),
      openapi({
        summary: "Notices about a resource",
        description:
          "Returns the notices in force (not expired, not withdrawn) about an SSH server (or a group holding it), an SSH group, an API or a repository, named as the caller sees it, sent by others, most urgent first. What the MCP's `ssh`, `api_call` and `commit_files` show with their result. Marks nothing received; empty for a resource the caller can't use. Accepts an API key.",
        tags,
        method: "GET",
      })
    )
    .input(noticeInput.about)
    .output(noticeOutput.about)
    .handler(({ context, input }) => noticeHandler.about({ context, input })),

  take: protectedProcedure
    .meta(
      keyAccess("notices:read"),
      openapi({
        summary: "Take the caller's pending notices",
        description:
          "Returns the caller's notices not received yet, not expired and not withdrawn, from organizations the caller and the sender still belong to, oldest first, and marks them received: each notice reaches each recipient once, whichever of their agents asks first. Accepts an API key.",
        tags,
        method: "POST",
      })
    )
    .output(noticeOutput.take)
    .handler(({ context }) => noticeHandler.take({ context })),

  listSent: protectedProcedure
    .meta(
      keyAccess("notices:read"),
      openapi({
        summary: "List the caller's sent notices",
        description:
          "Returns the notices and replies the caller sent in the last 30 days, newest first, each with its recipients, when they received it and when it was withdrawn. Reading marks nothing received. Accepts an API key.",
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
          "Returns the notices, replies and withdrawals addressed to the caller in the last 30 days, newest first, with when the caller's agents received each. Reading them does not mark them received. Only from a browser session: agents receive them by taking them.",
        tags,
        method: "GET",
      })
    )
    .input(noticeInput.listReceived)
    .output(noticeOutput.listReceived)
    .handler(({ context, input }) =>
      noticeHandler.listReceived({ context, input })
    ),

  listConversations: sessionProcedure
    .meta(
      openapi({
        summary: "List the caller's notice conversations",
        description:
          "Returns the caller's conversations of the last 30 days, the most recently active first: each a notice with the replies and withdrawals that refer back to it, as far as the caller sent or received them, oldest first. Each message says whether the caller sent it, with its recipients and when they received it, or when the caller's agents received it. Reading marks nothing received. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(noticeInput.listConversations)
    .output(noticeOutput.listConversations)
    .handler(({ context, input }) =>
      noticeConversationsHandler.list({ context, input })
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
