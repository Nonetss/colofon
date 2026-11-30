import { z } from "zod"
import { paginationCursor, paginationLimit } from "#shared/lists/pagination"

const page = {
  limit: paginationLimit(20, 100),
  cursor: paginationCursor(),
}

const message = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .describe("What the recipients' agents should tell them, as written")

const expiresInHours = z
  .number()
  .int()
  .min(1)
  .max(168)
  .default(24)
  .describe(
    "Hours the recipients' agents can still receive it; the history keeps it 30 days"
  )

const noticeId = z.uuid().describe("The notice's id, as notices show it")

const resource = z.object({
  kind: z
    .enum(["ssh_server", "ssh_group", "api", "repository"])
    .describe("An SSH server, an SSH server group, an API or a repository"),
  name: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .describe(
      "As the caller's agent sees it: its name, `<organization>/<group>/<server>`, `<organization>/<group>`, `<organization>/<api>`, or a repository's slug"
    ),
})

const dateTime = z.iso.datetime({ offset: true })

export const noticeInput = {
  send: z.object({
    message,
    organization: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Slug of one of the caller's organizations; may be omitted only when the caller belongs to exactly one"
      ),
    resource: resource
      .optional()
      .describe(
        "What it is about: it then reaches everyone who can use it, in every organization it is shared with, and shows with `ssh`, `api_call` and `commit_files` on it while in force. Leave `organization` out"
      ),
    to: z
      .array(z.string().trim().min(1).max(320))
      .max(100)
      .optional()
      .describe(
        "Members to notify, each by email or name (case-insensitive); omitted or empty for every member of the organization, or everyone who can use the resource, but the caller"
      ),
    level: z
      .enum(["info", "warning", "urgent"])
      .default("info")
      .describe("How serious it is"),
    startsAt: dateTime
      .optional()
      .describe("When what it announces starts, with a time zone"),
    endsAt: dateTime
      .optional()
      .describe(
        "When what it announces ends, with a time zone; it is also its expiry, at most 168 hours ahead"
      ),
    expiresInHours,
    includeSelf: z
      .boolean()
      .default(false)
      .describe(
        "Also send it to the caller, to see how a notice arrives without a second account"
      ),
    dryRun: z
      .boolean()
      .default(false)
      .describe(
        "Validate it and say who would receive it, without sending anything"
      ),
  }),
  withdraw: z.object({
    id: noticeId,
    message: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .describe(
        "Why it is withdrawn, or the correction; sent to those who had already received it"
      ),
  }),
  reply: z.object({
    id: noticeId,
    message,
    expiresInHours,
  }),
  about: resource,
  listSent: z.object(page),
  listReceived: z.object(page),
  listConversations: z.object(page),
}
