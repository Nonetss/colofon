import { useInfiniteQuery } from "@tanstack/react-query"
import type {
  NoticeReplyInput,
  NoticeWithdrawInput,
} from "@/features/profile/notices/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { orpc } from "@/lib/orpc/client"

const PAGE_SIZE = 20

// A withdrawal or a reply changes the conversations, under the `v1.notice`
// prefix.
const invalidate = [orpc.v1.notice.key()]

/**
 * The user's conversations of the last 30 days, the most recently active
 * first. The live stream refetches them when a notice changes.
 */
export function useConversations() {
  return useInfiniteQuery(
    orpc.v1.notice.listConversations.infiniteOptions({
      input: (cursor: string | null) => ({ limit: PAGE_SIZE, cursor }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    })
  )
}

/** Withdraws one of the user's notices. */
export const useNoticeWithdraw = () =>
  useOrpcMutation({
    mutationFn: (input: NoticeWithdrawInput) =>
      orpc.v1.notice.withdraw.call(input),
    success: "Aviso retirado",
    error: "No se pudo retirar el aviso",
    invalidate,
  })

/**
 * Replies to a notice the user received. Silent on success: the reply shows
 * in the conversation, like a sent chat message.
 */
export const useNoticeReply = () =>
  useOrpcMutation({
    mutationFn: (input: NoticeReplyInput) => orpc.v1.notice.reply.call(input),
    error: "No se pudo enviar la respuesta",
    invalidate,
  })
