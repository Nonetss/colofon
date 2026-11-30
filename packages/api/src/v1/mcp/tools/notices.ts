import type { CallToolResult } from "@modelcontextprotocol/server"
import { ORPCError } from "@orpc/server"
import type { z } from "zod"
import type { AppRouterClient } from "#router"
import { errorResult, textResult } from "#v1/mcp/shared/results"
import { noticeInput } from "#v1/notice/input"
import { noticeOutput } from "#v1/notice/output"
import { noticesText, placeText, resourceNoticesText } from "#v1/notice/text"

// The notice tools, served to every user: `notify` sends a notice to members
// of one of the caller's organizations, `notices` takes the caller's pending
// ones, `notices_sent` lists the sent ones, `notice_reply` answers one and
// `notice_withdraw` withdraws one. All go through `v1.notice` as the caller,
// so its membership rules and its exactly-once take apply.

/** The `v1.notice` procedures the notice tools call. */
export type NoticeClient = Pick<
  AppRouterClient["v1"]["notice"],
  "send" | "take" | "listSent" | "reply" | "withdraw" | "about"
>

/** What a tool acting on a resource needs to show the notices about it. */
export type NoticeAboutScope = { notice: Pick<NoticeClient, "about"> }

export const notifyInput = noticeInput.send
export const noticeReplyInput = noticeInput.reply
export const noticeWithdrawInput = noticeInput.withdraw
export const noticesSentInput = noticeInput.listSent

/** What `notices` returns as structured content. */
export const noticesOutput = noticeOutput.take

/** What `notices_sent` returns as structured content. */
export const noticesSentOutput = noticeOutput.listSent

type SentNotice = z.infer<typeof noticesSentOutput>["notices"][number]

const NONE = "No pending notices."
const NONE_SENT = "No notices sent in the last 30 days."

/** The refusals of `v1.notice` that the agent can fix or tell the user. */
const TOOL_ERROR_CODES = ["BAD_REQUEST", "NOT_FOUND", "CONFLICT"]

/**
 * A refusal of `v1.notice` as a tool error opening with `lead`; anything
 * else is rethrown.
 */
function refusal(error: unknown, lead: string): CallToolResult {
  if (!(error instanceof ORPCError)) throw error
  if (!TOOL_ERROR_CODES.includes(error.code)) throw error
  return errorResult(`${lead}: ${error.message}.`)
}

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
    const recipients = `${sent.recipients.join(", ")} (${placeText(sent)}, ${audienceText(sent)})`
    if (sent.id === null) {
      return textResult(
        `Dry run, nothing was sent. It would reach ${recipients}, until ${sent.expiresAt}.`
      )
    }
    const lines = [
      `Sent to ${recipients}, id ${sent.id}.`,
      `Their agents can receive it until ${sent.expiresAt}; each person gets it once, with their next message. \`notice_withdraw\` with this id withdraws it.`,
    ]
    return textResult(lines.join("\n"))
  } catch (error) {
    return refusal(
      error,
      "The notice was not sent. Fix the organization or the recipients and try again"
    )
  }
}

function audienceText(sent: {
  wholeOrganization: boolean
  resource: unknown
}): string {
  if (!sent.wholeOrganization) return "named members"
  if (sent.resource !== null) return "everyone who can use it"
  return "the whole organization"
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

/** `notice_reply`: answer a notice the user was sent, to its sender. */
export async function noticeReplyTool({
  notice,
  input,
}: {
  notice: NoticeClient
  input: z.input<typeof noticeReplyInput>
}): Promise<CallToolResult> {
  try {
    const reply = await notice.reply(input)
    return textResult(
      `Reply sent to ${reply.recipient} (${placeText(reply)}), id ${reply.id}; their agents can receive it until ${reply.expiresAt}.`
    )
  } catch (error) {
    return refusal(error, "The reply was not sent")
  }
}

/** `notice_withdraw`: withdraw one of the user's notices. */
export async function noticeWithdrawTool({
  notice,
  input,
}: {
  notice: NoticeClient
  input: z.input<typeof noticeWithdrawInput>
}): Promise<CallToolResult> {
  try {
    const withdrawn = await notice.withdraw(input)
    const lines = [`Notice ${withdrawn.id} withdrawn.`]
    if (withdrawn.informed.length > 0) {
      lines.push(
        `${withdrawn.informed.join(", ")} had received it and will get the withdrawal.`
      )
    }
    if (withdrawn.stopped.length > 0) {
      lines.push(
        `${withdrawn.stopped.join(", ")} had not received it and no longer will.`
      )
    }
    return textResult(lines.join("\n"))
  } catch (error) {
    return refusal(error, "The notice was not withdrawn")
  }
}

/** `notices_sent`: the user's sent notices, with who received each. */
export async function noticesSentTool({
  notice,
  input,
}: {
  notice: NoticeClient
  input: z.input<typeof noticesSentInput>
}): Promise<CallToolResult> {
  const page = await notice.listSent(input)
  const structuredContent: z.infer<typeof noticesSentOutput> = page
  if (page.notices.length === 0) {
    return { ...textResult(NONE_SENT), structuredContent }
  }
  const now = new Date()
  const lines = page.notices.map((sent) => sentItem(sent, now))
  if (page.nextCursor !== null) {
    lines.push(`More with \`cursor\` ${page.nextCursor}.`)
  }
  return { ...textResult(lines.join("\n")), structuredContent }
}

function sentItem(sent: SentNotice, now: Date): string {
  const recipients = sent.recipients
    .map(
      (recipient) => `${recipient.name} (${receivedText(recipient.takenAt)})`
    )
    .join(", ")
  const message = sent.message.split("\n").join("\n  ")
  return `- id ${sent.id}, ${placeText(sent)}, ${sent.createdAt}, ${sentState(sent, now)}${replyText(sent)}: ${message}\n  To: ${recipients}`
}

function receivedText(takenAt: string | null): string {
  if (takenAt === null) return "not received"
  return `received ${takenAt}`
}

function sentState(sent: SentNotice, now: Date): string {
  if (sent.withdrawnAt !== null) return `withdrawn ${sent.withdrawnAt}`
  if (new Date(sent.expiresAt).getTime() <= now.getTime()) return "expired"
  return `until ${sent.expiresAt}`
}

function replyText(sent: SentNotice): string {
  if (sent.kind !== "reply") return ""
  if (sent.refersTo === null) return ", a reply"
  const [firstLine = ""] = sent.refersTo.message.split("\n")
  return `, a reply to «${firstLine}»`
}

/**
 * The notices in force about the resource a tool just acted on, as text to
 * add after its result; empty when there are none. Reading them never fails
 * the tool: a notice is no reason for a command or a commit to fail.
 */
export async function resourceNoticesSuffix(
  notice: NoticeAboutScope["notice"],
  resource: z.input<typeof noticeInput.about>
): Promise<string> {
  try {
    const { notices } = await notice.about(resource)
    const text = resourceNoticesText(notices)
    if (text === "") return ""
    return `\n\n${text}`
  } catch {
    return ""
  }
}
