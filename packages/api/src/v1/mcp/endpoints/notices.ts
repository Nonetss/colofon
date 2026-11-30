import type { NoticeClient } from "#v1/mcp/tools/notices"
import { noticesText } from "#v1/notice/text"

// `POST /mcp/notices`, what a Claude Code `UserPromptSubmit` hook calls with
// every message the user sends: the caller's pending notices, taken, as the
// text the hook adds to the agent's context. Plain text so the hook is a
// single `curl`; nothing at all when there are none.

const NO_STORE = { "cache-control": "no-store" }

/** Takes the caller's pending notices and answers them as text, or 204. */
export async function serveNotices(
  take: NoticeClient["take"]
): Promise<Response> {
  const { notices } = await take()
  if (notices.length === 0) {
    return new Response(null, { status: 204, headers: NO_STORE })
  }
  return new Response(noticesText(notices), {
    status: 200,
    headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" },
  })
}
