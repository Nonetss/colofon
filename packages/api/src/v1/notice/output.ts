import { z } from "zod"

const organization = z.object({ slug: z.string(), name: z.string() })

const resource = z
  .object({
    kind: z.enum(["ssh_server", "ssh_group", "api", "repository"]),
    name: z.string().describe("Its own name, or a repository's slug"),
  })
  .describe("What it is about; it then belongs to no organization")

const level = z.enum(["info", "warning", "urgent"])

const timing = {
  level,
  startsAt: z
    .string()
    .nullable()
    .describe("When what it announces starts; null without a window"),
  endsAt: z
    .string()
    .nullable()
    .describe("When what it announces ends; null without a window"),
}

const noticeKind = z
  .enum(["notice", "reply", "withdrawal"])
  .describe(
    "A notice; a reply to `refersTo`, sent to its sender; or the withdrawal of `refersTo`, whose message is the reason"
  )

const noticeFields = {
  id: z.string(),
  kind: noticeKind,
  refersTo: z
    .object({ message: z.string() })
    .nullable()
    .describe(
      "The notice a reply answers or a withdrawal withdraws; null for a notice, or once it left the history"
    ),
  organization: organization
    .nullable()
    .describe("Null for a notice about a resource"),
  resource: resource.nullable(),
  wholeOrganization: z
    .boolean()
    .describe(
      "Sent to every member, or everyone who can use the resource, but the sender, not to named members"
    ),
  ...timing,
  message: z.string(),
  createdAt: z.string(),
  expiresAt: z
    .string()
    .describe("Until when the recipients' agents can receive it"),
}

const withdrawnAt = z
  .string()
  .nullable()
  .describe("When its sender withdrew it; null unless withdrawn")

const takenNotice = z.object({
  ...noticeFields,
  sender: z.object({ name: z.string() }),
})

const aboutNotice = z.object({
  id: z.string(),
  resource,
  sender: z.object({ name: z.string() }),
  ...timing,
  message: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
})

const sentNotice = z.object({
  ...noticeFields,
  withdrawnAt,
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
  withdrawnAt,
  sender: z.object({ name: z.string() }),
  takenAt: z
    .string()
    .nullable()
    .describe("When one of the caller's agents received it; null until then"),
})

const conversationMessage = z.object({
  ...noticeFields,
  withdrawnAt,
  mine: z.boolean().describe("The caller sent it"),
  sender: z.object({ name: z.string() }),
  takenAt: z
    .string()
    .nullable()
    .describe(
      "When one of the caller's agents received it; null until then, and for the caller's own"
    ),
  recipients: z
    .array(
      z.object({
        name: z.string(),
        email: z.string(),
        takenAt: z.string().nullable(),
      })
    )
    .describe("For the caller's own, each recipient by name; empty otherwise"),
})

const conversation = z.object({
  id: z.string().describe("The id of its first message"),
  organization: organization.nullable(),
  resource: resource.nullable(),
  wholeOrganization: z
    .boolean()
    .describe("Its first message went to the whole organization or audience"),
  lastActivityAt: z.string().describe("When its latest message was sent"),
  messages: z
    .array(conversationMessage)
    .describe("Those the caller sent or received, oldest first"),
})

export const noticeOutput = {
  send: z.object({
    id: z.string().nullable().describe("Null on a dry run"),
    dryRun: z.boolean().describe("Nothing was sent"),
    organization: organization.nullable(),
    resource: resource.nullable(),
    wholeOrganization: z.boolean(),
    recipients: z.array(z.string()).describe("Their names"),
    expiresAt: z.string(),
  }),
  withdraw: z.object({
    id: z.string(),
    withdrawnAt: z.string(),
    informed: z
      .array(z.string())
      .describe(
        "Names of the recipients who had received it and will get the withdrawal"
      ),
    stopped: z
      .array(z.string())
      .describe("Names of the recipients who will no longer receive it"),
  }),
  reply: z.object({
    id: z.string(),
    organization: organization.nullable(),
    resource: resource.nullable(),
    recipient: z.string().describe("The replied notice's sender's name"),
    expiresAt: z.string(),
  }),
  about: z.object({
    notices: z
      .array(aboutNotice)
      .describe("In force, most urgent first, then oldest first"),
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
  listConversations: z.object({
    conversations: z
      .array(conversation)
      .describe("The most recently active first"),
    nextCursor: z.string().nullable(),
  }),
  purge: z.object({ deleted: z.number().int() }),
}

export type TakenNotice = z.infer<typeof takenNotice>
export type NoticeKind = z.infer<typeof noticeKind>
export type AboutNotice = z.infer<typeof aboutNotice>
export type ConversationMessage = z.infer<typeof conversationMessage>
