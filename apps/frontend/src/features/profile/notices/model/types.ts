import type { AppRouterClient } from "@nonete/api/router"

type NoticeClient = AppRouterClient["v1"]["notice"]

export type SentNotice = Awaited<
  ReturnType<NoticeClient["listSent"]>
>["notices"][number]

export type SentRecipient = SentNotice["recipients"][number]

export type ReceivedNotice = Awaited<
  ReturnType<NoticeClient["listReceived"]>
>["notices"][number]
