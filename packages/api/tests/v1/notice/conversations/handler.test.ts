import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test"
import { NOW, noticeRow } from "@nonete/db/testing"
import { call } from "@orpc/server"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import { noticeConversationsHandler } from "#v1/notice/conversations/handler"
import { noticeRouter } from "#v1/notice/router"

const context = userContext()
const ME = "user-id"
const LUIS = "user-luis"
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const acme = { slug: "acme", name: "Acme" }

function hoursAgo(hours: number): Date {
  return new Date(NOW.getTime() - hours * HOUR)
}

function light(id: string, createdAt: Date, refersToId: string | null = null) {
  return { id, refersToId, createdAt }
}

beforeEach(() => {
  fakeDb.reset()
  setSystemTime(NOW)
})

afterEach(() => setSystemTime())

describe("notice.listConversations", () => {
  test("joins a sent notice and the reply to it, with each side's receipts", async () => {
    const sentAt = hoursAgo(5)
    const repliedAt = hoursAgo(2)
    const takenAt = hoursAgo(4)
    fakeDb.queue(
      "select",
      // The caller's sent notices, then those addressed to them.
      [light("notice-1", sentAt)],
      [{ ...light("reply-1", repliedAt, "notice-1"), takenAt: null }],
      // The page's rows.
      [
        {
          notice: noticeRow({ id: "notice-1", createdAt: sentAt }),
          organization: acme,
          senderName: "Ana",
          referredMessage: null,
        },
        {
          notice: noticeRow({
            id: "reply-1",
            senderId: LUIS,
            kind: "reply",
            refersToId: "notice-1",
            wholeOrganization: false,
            message: "Ok",
            createdAt: repliedAt,
          }),
          organization: acme,
          senderName: "Luis",
          referredMessage: "Voy a cambiar el DNS",
        },
      ],
      // The recipients of the caller's own.
      [
        {
          noticeId: "notice-1",
          takenAt,
          name: "Luis",
          email: "luis@acme.test",
        },
      ]
    )

    const result = await noticeConversationsHandler.list({
      context,
      input: { limit: 20 },
    })

    expect(result.nextCursor).toBeNull()
    expect(result.conversations).toHaveLength(1)
    const [conversation] = result.conversations
    expect(conversation?.id).toBe("notice-1")
    expect(conversation?.organization).toEqual(acme)
    expect(conversation?.wholeOrganization).toBe(true)
    expect(conversation?.lastActivityAt).toBe(repliedAt.toISOString())
    expect(conversation?.messages).toEqual([
      {
        id: "notice-1",
        kind: "notice",
        refersTo: null,
        organization: acme,
        resource: null,
        level: "info",
        startsAt: null,
        endsAt: null,
        wholeOrganization: true,
        message: "Voy a cambiar el DNS",
        createdAt: sentAt.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        withdrawnAt: null,
        mine: true,
        sender: { name: "Ana" },
        takenAt: null,
        recipients: [
          {
            name: "Luis",
            email: "luis@acme.test",
            takenAt: takenAt.toISOString(),
          },
        ],
      },
      {
        id: "reply-1",
        kind: "reply",
        refersTo: { message: "Voy a cambiar el DNS" },
        organization: acme,
        resource: null,
        level: "info",
        startsAt: null,
        endsAt: null,
        wholeOrganization: false,
        message: "Ok",
        createdAt: repliedAt.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        withdrawnAt: null,
        mine: false,
        sender: { name: "Luis" },
        takenAt: null,
        recipients: [],
      },
    ])
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a received notice carries when the caller's agent took it, and loads no recipients", async () => {
    const takenAt = hoursAgo(1)
    fakeDb.queue(
      "select",
      [],
      [{ ...light("notice-2", hoursAgo(3)), takenAt }],
      [
        {
          notice: noticeRow({
            id: "notice-2",
            senderId: LUIS,
            createdAt: hoursAgo(3),
          }),
          organization: acme,
          senderName: "Luis",
          referredMessage: null,
        },
      ]
    )

    const result = await noticeConversationsHandler.list({
      context,
      input: { limit: 20 },
    })

    const message = result.conversations[0]?.messages[0]
    expect(message?.mine).toBe(false)
    expect(message?.takenAt).toBe(takenAt.toISOString())
    expect(message?.recipients).toEqual([])
    expect(fakeDb.calls("select")).toHaveLength(3)
  })

  test("pages by latest activity, with a cursor for the rest", async () => {
    fakeDb.queue(
      "select",
      [light("old", hoursAgo(10)), light("new", hoursAgo(1))],
      [],
      [
        {
          notice: noticeRow({ id: "new", createdAt: hoursAgo(1) }),
          organization: acme,
          senderName: "Ana",
          referredMessage: null,
        },
      ],
      []
    )

    const result = await noticeConversationsHandler.list({
      context,
      input: { limit: 1 },
    })

    expect(result.conversations.map((each) => each.id)).toEqual(["new"])
    expect(result.nextCursor).toBe(`${hoursAgo(1).toISOString()}|new`)
  })

  test("nothing in the history: no conversations, and nothing else read", async () => {
    fakeDb.queue("select", [], [])

    const result = await noticeConversationsHandler.list({
      context,
      input: { limit: 20 },
    })

    expect(result).toEqual({ conversations: [], nextCursor: null })
    expect(fakeDb.calls("select")).toHaveLength(2)
  })

  test("only the caller's own notices load recipients", async () => {
    fakeDb.queue(
      "select",
      [light("mine", hoursAgo(1))],
      [],
      [
        {
          notice: noticeRow({
            id: "mine",
            senderId: ME,
            createdAt: hoursAgo(1),
          }),
          organization: acme,
          senderName: "Ana",
          referredMessage: null,
        },
      ],
      []
    )

    await noticeConversationsHandler.list({ context, input: { limit: 20 } })

    expect(fakeDb.calls("select")).toHaveLength(4)
  })

  test("an API key is FORBIDDEN", async () => {
    await expectErrorCode(
      call(
        noticeRouter.listConversations,
        { limit: 20 },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
  })
})
