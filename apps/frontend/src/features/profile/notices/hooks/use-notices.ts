import { useInfiniteQuery } from "@tanstack/react-query"
import type {
  NoticeReplyInput,
  NoticeWithdrawInput,
} from "@/features/profile/notices/model/types"
import { useOrpcMutation } from "@/hooks/mutation/use-orpc-mutation"
import { orpc } from "@/lib/orpc/client"

const PAGE_SIZE = 20

// A withdrawal changes the sent list; a reply adds to it. Both lists share
// the `v1.notice` prefix.
const invalidate = [orpc.v1.notice.key()]

/** The user's sent notices of the last 30 days, newest first. */
export function useSentNotices() {
  return useInfiniteQuery(
    orpc.v1.notice.listSent.infiniteOptions({
      input: (cursor: string | null) => ({ limit: PAGE_SIZE, cursor }),
      initialPageParam: null,
      getNextPageParam: (lastPage) => lastPage.nextCursor,
    })
  )
}

/** The notices sent to the user in the last 30 days, newest first. */
export function useReceivedNotices() {
  return useInfiniteQuery(
    orpc.v1.notice.listReceived.infiniteOptions({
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

/** Replies to a notice the user received. */
export const useNoticeReply = () =>
  useOrpcMutation({
    mutationFn: (input: NoticeReplyInput) => orpc.v1.notice.reply.call(input),
    success: (reply) => `Respuesta enviada a ${reply.recipient}`,
    error: "No se pudo enviar la respuesta",
    invalidate,
  })
