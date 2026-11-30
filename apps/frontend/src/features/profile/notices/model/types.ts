import type { AppRouterClient } from "@nonete/api/router"

type NoticeClient = AppRouterClient["v1"]["notice"]

export type SentNotice = Awaited<
  ReturnType<NoticeClient["listSent"]>
>["notices"][number]

export type SentRecipient = SentNotice["recipients"][number]

export type ReceivedNotice = Awaited<
  ReturnType<NoticeClient["listReceived"]>
>["notices"][number]

export type NoticeWithdrawInput = Parameters<NoticeClient["withdraw"]>[0]

export type NoticeReplyInput = Parameters<NoticeClient["reply"]>[0]

export type Conversation = Awaited<
  ReturnType<NoticeClient["listConversations"]>
>["conversations"][number]

export type ConversationMessage = Conversation["messages"][number]
