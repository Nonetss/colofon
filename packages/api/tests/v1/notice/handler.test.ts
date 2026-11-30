import {
  afterEach,
  beforeEach,
  describe,
  expect,
  setSystemTime,
  test,
} from "bun:test"
import { NOW, noticeRow, stepArgs } from "@nonete/db/testing"
import { call, ORPCError } from "@orpc/server"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import { noticeHandler } from "#v1/notice/handler"
import { noticeRouter } from "#v1/notice/router"

const context = userContext()
const SENDER_ID = "user-id"
const acme = { id: "org-acme", slug: "acme", name: "Acme" }
const casa = { id: "org-casa", slug: "casa", name: "Casa" }
const ana = { id: SENDER_ID, name: "Ana", email: "ana@acme.test" }
const luis = { id: "user-luis", name: "Luis", email: "luis@acme.test" }
const marta = { id: "user-marta", name: "Marta", email: "marta@acme.test" }
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

function sendInput(overrides: {
  organization?: string
  to?: string[]
  expiresInHours?: number
}) {
  return {
    message: "Voy a cambiar el DNS",
    expiresInHours: 24,
    ...overrides,
  }
}

/** The sender's memberships, then the organization's members. */
function queueOrganization(memberships = [acme], members = [ana, luis, marta]) {
  fakeDb.queue("select", memberships, members)
}

/** The message of the `ORPCError` of `code` that `promise` rejects with. */
async function rejectedMessage(
  promise: Promise<unknown>,
  code: string
): Promise<string> {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  )
  expect(error).toBeInstanceOf(ORPCError)
  if (!(error instanceof ORPCError)) return ""
  expect(error.code).toBe(code)
  return error.message
}

beforeEach(() => {
  fakeDb.reset()
  setSystemTime(NOW)
})

afterEach(() => setSystemTime())

describe("notice.send", () => {
  test("to the whole organization: every member but the sender, 24 hours", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({
      context,
      input: sendInput({ organization: "acme" }),
    })

    expect(result).toEqual({
      id: "notice-1",
      organization: { slug: "acme", name: "Acme" },
      wholeOrganization: true,
      recipients: ["Luis", "Marta"],
      expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
    })
    const [created, recipients] = fakeDb.calls("insert")
    if (!created || !recipients) throw new Error("expected two inserts")
    expect(stepArgs(created, "values")[0]).toMatchObject({
      senderId: SENDER_ID,
      organizationId: "org-acme",
      message: "Voy a cambiar el DNS",
      wholeOrganization: true,
    })
    expect(stepArgs(recipients, "values")[0]).toEqual([
      { noticeId: "notice-1", userId: "user-luis" },
      { noticeId: "notice-1", userId: "user-marta" },
    ])
    expect(fakeDb.calls("transaction")).toHaveLength(1)
  })

  test("the only organization is used when none is given", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({ context, input: sendInput({}) })

    expect(result.organization.slug).toBe("acme")
  })

  test("named members by email and by name, ignoring case, once each", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({
      context,
      input: sendInput({
        organization: "acme",
        to: ["LUIS@acme.test", "luis", "ana"],
      }),
    })

    expect(result.wholeOrganization).toBe(false)
    expect(result.recipients).toEqual(["Luis"])
    const [, recipients] = fakeDb.calls("insert")
    if (!recipients) throw new Error("expected the recipients insert")
    expect(stepArgs(recipients, "values")[0]).toEqual([
      { noticeId: "notice-1", userId: "user-luis" },
    ])
  })

  test("a custom lifetime sets the expiry", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({
      context,
      input: sendInput({ organization: "acme", expiresInHours: 2 }),
    })

    expect(result.expiresAt).toBe(
      new Date(NOW.getTime() + 2 * HOUR).toISOString()
    )
  })

  test("a sender without organizations is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("select", [])

    await expectErrorCode(
      noticeHandler.send({ context, input: sendInput({}) }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("an organization the sender doesn't belong to is NOT_FOUND", async () => {
    fakeDb.queue("select", [acme])

    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({ organization: "otra" }),
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("several organizations without a slug is BAD_REQUEST naming them", async () => {
    fakeDb.queue("select", [acme, casa])

    const message = await rejectedMessage(
      noticeHandler.send({ context, input: sendInput({}) }),
      "BAD_REQUEST"
    )
    expect(message).toContain("acme, casa")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("an unknown recipient is BAD_REQUEST listing the members", async () => {
    queueOrganization()

    const message = await rejectedMessage(
      noticeHandler.send({
        context,
        input: sendInput({ organization: "acme", to: ["pepe"] }),
      }),
      "BAD_REQUEST"
    )
    expect(message).toContain("«pepe»")
    expect(message).toContain("Luis <luis@acme.test>")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a name shared by several members is BAD_REQUEST", async () => {
    const otherLuis = { id: "user-luis-2", name: "Luis", email: "l2@acme.test" }
    queueOrganization([acme], [ana, luis, otherLuis])

    const message = await rejectedMessage(
      noticeHandler.send({
        context,
        input: sendInput({ organization: "acme", to: ["luis"] }),
      }),
      "BAD_REQUEST"
    )
    expect(message).toContain("varios miembros")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a notice only for the sender is BAD_REQUEST", async () => {
    queueOrganization([acme], [ana])

    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({ organization: "acme" }),
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("an API key may send", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await call(noticeRouter.send, sendInput({}), {
      context: apiKeyContext(),
    })

    expect(result.id).toBe("notice-1")
  })
})

describe("notice.take", () => {
  test("nothing pending answers no notices with a single update", async () => {
    fakeDb.queue("update", [])

    const result = await noticeHandler.take({ context })

    expect(result).toEqual({ notices: [] })
    expect(fakeDb.calls("select")).toEqual([])
  })

  test("marks the caller's notices received and returns them", async () => {
    fakeDb.queue("update", [{ noticeId: "notice-1" }])
    fakeDb.queue("select", [
      {
        notice: noticeRow({ id: "notice-1", wholeOrganization: false }),
        organization: { slug: "acme", name: "Acme" },
        senderName: "Ana",
      },
    ])

    const result = await noticeHandler.take({ context })

    expect(result.notices).toEqual([
      {
        id: "notice-1",
        organization: { slug: "acme", name: "Acme" },
        wholeOrganization: false,
        message: "Voy a cambiar el DNS",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        sender: { name: "Ana" },
      },
    ])
    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("expected the update")
    expect(stepArgs(update, "set")[0]).toEqual({ takenAt: NOW })
  })

  test("an API key may take", async () => {
    fakeDb.queue("update", [])

    const result = await call(noticeRouter.take, undefined, {
      context: apiKeyContext(),
    })

    expect(result).toEqual({ notices: [] })
  })
})

describe("notice.listSent", () => {
  test("each notice with its recipients and when they received it", async () => {
    const takenAt = new Date(NOW.getTime() + HOUR)
    fakeDb.queue(
      "select",
      [
        {
          notice: noticeRow({ id: "notice-1" }),
          organization: { slug: "acme", name: "Acme" },
        },
      ],
      [
        {
          noticeId: "notice-1",
          takenAt,
          name: "Luis",
          email: "luis@acme.test",
        },
        {
          noticeId: "notice-1",
          takenAt: null,
          name: "Marta",
          email: "marta@acme.test",
        },
      ]
    )

    const result = await noticeHandler.listSent({
      context,
      input: { limit: 20 },
    })

    expect(result.nextCursor).toBeNull()
    expect(result.notices).toEqual([
      {
        id: "notice-1",
        organization: { slug: "acme", name: "Acme" },
        wholeOrganization: true,
        message: "Voy a cambiar el DNS",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        recipients: [
          {
            name: "Luis",
            email: "luis@acme.test",
            takenAt: takenAt.toISOString(),
          },
          { name: "Marta", email: "marta@acme.test", takenAt: null },
        ],
      },
    ])
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a full page has a cursor at its last notice", async () => {
    const rows = ["notice-1", "notice-2"].map((id) => ({
      notice: noticeRow({ id }),
      organization: { slug: "acme", name: "Acme" },
    }))
    fakeDb.queue("select", rows, [])

    const result = await noticeHandler.listSent({
      context,
      input: { limit: 1 },
    })

    expect(result.notices.map((notice) => notice.id)).toEqual(["notice-1"])
    expect(result.nextCursor).toBe(`${NOW.toISOString()}|notice-1`)
  })

  test("no notices skips the recipients query", async () => {
    fakeDb.queue("select", [])

    const result = await noticeHandler.listSent({
      context,
      input: { limit: 20 },
    })

    expect(result).toEqual({ notices: [], nextCursor: null })
    expect(fakeDb.calls("select")).toHaveLength(1)
  })

  test("an API key is FORBIDDEN", async () => {
    await expectErrorCode(
      call(noticeRouter.listSent, { limit: 20 }, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
  })
})

describe("notice.listReceived", () => {
  test("returns the caller's notices without marking them received", async () => {
    fakeDb.queue("select", [
      {
        notice: noticeRow({ id: "notice-1", senderId: "user-luis" }),
        organization: { slug: "acme", name: "Acme" },
        senderName: "Luis",
        takenAt: null,
      },
    ])

    const result = await noticeHandler.listReceived({
      context,
      input: { limit: 20 },
    })

    expect(result.notices).toEqual([
      {
        id: "notice-1",
        organization: { slug: "acme", name: "Acme" },
        wholeOrganization: true,
        message: "Voy a cambiar el DNS",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        sender: { name: "Luis" },
        takenAt: null,
      },
    ])
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("an API key is FORBIDDEN", async () => {
    await expectErrorCode(
      call(
        noticeRouter.listReceived,
        { limit: 20 },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
  })
})

describe("notice.purge", () => {
  test("deletes the notices older than 30 days", async () => {
    fakeDb.queue("delete", [{ id: "notice-old" }])

    const result = await noticeHandler.purge()

    expect(result).toEqual({ deleted: 1 })
    expect(fakeDb.calls("delete")).toHaveLength(1)
  })
})
