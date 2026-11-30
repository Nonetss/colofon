import type { CallToolResult } from "@modelcontextprotocol/server"
import { ORPCError } from "@orpc/server"
import type { z } from "zod"
import type { AppRouterClient } from "#router"
import { errorResult, textResult } from "#v1/mcp/shared/results"
import { noticeInput } from "#v1/notice/input"
import { noticeOutput } from "#v1/notice/output"
import { noticesText } from "#v1/notice/text"

// The notice tools, served to every user: `notify` sends a notice to members
// of one of the caller's organizations and `notices` takes the caller's
// pending ones. Both go through `v1.notice` as the caller, so its membership
// rules and its exactly-once take apply.

/** The `v1.notice` procedures the notice tools call. */
export type NoticeClient = Pick<
  AppRouterClient["v1"]["notice"],
  "send" | "take"
>

export const notifyInput = noticeInput.send

/** What `notices` returns as structured content. */
export const noticesOutput = noticeOutput.take

const NONE = "No pending notices."

/** `notify`: send a notice to some members of an organization, or all. */
export async function notifyTool({
  notice,
  input,
}: {
  notice: NoticeClient
  input: z.input<typeof notifyInput>
}): Promise<CallToolResult> {
  try {
    const sent = await notice.send(input)
    const audience = audienceText(sent.wholeOrganization)
    const lines = [
      `Sent to ${sent.recipients.join(", ")} (${sent.organization.slug}, ${audience}).`,
      `Their agents can receive it until ${sent.expiresAt}; each person gets it once, with their next message.`,
    ]
    return textResult(lines.join("\n"))
  } catch (error) {
    if (!(error instanceof ORPCError)) throw error
    if (error.code === "BAD_REQUEST" || error.code === "NOT_FOUND") {
      return errorResult(
        `The notice was not sent: ${error.message}. Fix the organization or the recipients and try again.`
      )
    }
    throw error
  }
}

function audienceText(wholeOrganization: boolean): string {
  if (wholeOrganization) return "the whole organization"
  return "named members"
}

/** `notices`: take the caller's pending notices, marking them received. */
export async function noticesTool({
  notice,
}: {
  notice: NoticeClient
}): Promise<CallToolResult> {
  const taken = await notice.take()
  const structuredContent: z.infer<typeof noticesOutput> = taken
  if (taken.notices.length === 0) {
    return { ...textResult(NONE), structuredContent }
  }
  return { ...textResult(noticesText(taken.notices)), structuredContent }
}
