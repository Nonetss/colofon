import { z } from "zod"

const organization = z.object({ slug: z.string(), name: z.string() })

const noticeFields = {
  id: z.string(),
  organization,
  wholeOrganization: z
    .boolean()
    .describe("Sent to every member but the sender, not to named members"),
  message: z.string(),
  createdAt: z.string(),
  expiresAt: z
    .string()
    .describe("Until when the recipients' agents can receive it"),
}

const takenNotice = z.object({
  ...noticeFields,
  sender: z.object({ name: z.string() }),
})

const sentNotice = z.object({
  ...noticeFields,
  recipients: z
    .array(
      z.object({
        name: z.string(),
        email: z.string(),
        takenAt: z
          .string()
          .nullable()
          .describe("When one of their agents received it; null until then"),
      })
    )
    .describe("By name"),
})

const receivedNotice = z.object({
  ...noticeFields,
  sender: z.object({ name: z.string() }),
  takenAt: z
    .string()
    .nullable()
    .describe("When one of the caller's agents received it; null until then"),
})

export const noticeOutput = {
  send: z.object({
    id: z.string(),
    organization,
    wholeOrganization: z.boolean(),
    recipients: z.array(z.string()).describe("Their names"),
    expiresAt: z.string(),
  }),
  take: z.object({
    notices: z.array(takenNotice).describe("Oldest first"),
  }),
  listSent: z.object({
    notices: z.array(sentNotice),
    nextCursor: z.string().nullable(),
  }),
  listReceived: z.object({
    notices: z.array(receivedNotice),
    nextCursor: z.string().nullable(),
  }),
  purge: z.object({ deleted: z.number().int() }),
}

export type TakenNotice = z.infer<typeof takenNotice>
