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
    to: z
      .array(z.string().trim().min(1).max(320))
      .max(100)
      .optional()
      .describe(
        "Members to notify, each by email or name (case-insensitive); omitted or empty for every member of the organization but the caller"
      ),
    expiresInHours,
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
  listSent: z.object(page),
  listReceived: z.object(page),
}
