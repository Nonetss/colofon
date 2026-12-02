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
import type { z } from "zod"
import {
  apiKeyContext,
  limitedScope,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive } from "#tests/fixtures/live"
import { noticeHandler } from "#v1/notice/handler"
import type { noticeInput } from "#v1/notice/input"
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

type SendInput = z.infer<typeof noticeInput.send>

function sendInput(overrides: Partial<SendInput>): SendInput {
  return {
    message: "Voy a cambiar el DNS",
    expiresInHours: 24,
    dryRun: false,
    includeSelf: false,
    level: "info",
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
  resetLive()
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
      dryRun: false,
      organization: { slug: "acme", name: "Acme" },
      resource: null,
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
    expect(liveCalls.published).toEqual([
      { users: [SENDER_ID, "user-luis", "user-marta"], topics: ["notices"] },
    ])
  })

  test("the only organization is used when none is given", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({ context, input: sendInput({}) })

    expect(result.organization?.slug).toBe("acme")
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
    expect(liveCalls.published).toEqual([])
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

  test("includeSelf adds the sender, even alone in the organization", async () => {
    queueOrganization([acme], [ana])
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({
      context,
      input: sendInput({ includeSelf: true }),
    })

    expect(result.recipients).toEqual(["Ana"])
    const [, recipients] = fakeDb.calls("insert")
    if (!recipients) throw new Error("expected the recipients insert")
    expect(stepArgs(recipients, "values")[0]).toEqual([
      { noticeId: "notice-1", userId: SENDER_ID },
    ])
    expect(liveCalls.published).toEqual([
      { users: [SENDER_ID], topics: ["notices"] },
    ])
  })

  test("a dry run answers the recipients and writes nothing", async () => {
    queueOrganization()

    const result = await noticeHandler.send({
      context,
      input: sendInput({ organization: "acme", dryRun: true }),
    })

    expect(result).toMatchObject({
      id: null,
      dryRun: true,
      recipients: ["Luis", "Marta"],
    })
    expect(fakeDb.calls("insert")).toEqual([])
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("a dry run still refuses an unknown recipient", async () => {
    queueOrganization()

    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({ organization: "acme", to: ["pepe"], dryRun: true }),
      }),
      "BAD_REQUEST"
    )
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
    expect(liveCalls.published).toEqual([])
  })

  test("tells the caller and each sender once that they were received", async () => {
    fakeDb.queue("update", [
      { noticeId: "notice-1" },
      { noticeId: "notice-2" },
      { noticeId: "notice-3" },
    ])
    const taken = (id: string, senderId: string) => ({
      notice: noticeRow({ id, senderId }),
      organization: { slug: "acme", name: "Acme" },
      senderName: "Ana",
      referredMessage: null,
    })
    fakeDb.queue("select", [
      taken("notice-1", "user-luis"),
      taken("notice-2", "user-marta"),
      taken("notice-3", "user-luis"),
    ])

    await noticeHandler.take({ context })

    expect(liveCalls.published).toEqual([
      { users: [SENDER_ID, "user-luis", "user-marta"], topics: ["notices"] },
    ])
  })

  test("marks the caller's notices received and returns them", async () => {
    fakeDb.queue("update", [{ noticeId: "notice-1" }])
    fakeDb.queue("select", [
      {
        notice: noticeRow({ id: "notice-1", wholeOrganization: false }),
        organization: { slug: "acme", name: "Acme" },
        senderName: "Ana",
        referredMessage: null,
      },
    ])

    const result = await noticeHandler.take({ context })

    expect(result.notices).toEqual([
      {
        id: "notice-1",
        kind: "notice",
        refersTo: null,
        organization: { slug: "acme", name: "Acme" },
        resource: null,
        level: "info",
        startsAt: null,
        endsAt: null,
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

  test("a reply or withdrawal carries the notice it refers to", async () => {
    fakeDb.queue("update", [{ noticeId: "notice-2" }])
    fakeDb.queue("select", [
      {
        notice: noticeRow({
          id: "notice-2",
          kind: "withdrawal",
          refersToId: "notice-1",
          message: "",
        }),
        organization: { slug: "acme", name: "Acme" },
        senderName: "Ana",
        referredMessage: "Voy a cambiar el DNS",
      },
    ])

    const result = await noticeHandler.take({ context })

    expect(result.notices[0]).toMatchObject({
      kind: "withdrawal",
      refersTo: { message: "Voy a cambiar el DNS" },
      message: "",
    })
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
          referredMessage: null,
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
        kind: "notice",
        refersTo: null,
        organization: { slug: "acme", name: "Acme" },
        resource: null,
        level: "info",
        startsAt: null,
        endsAt: null,
        wholeOrganization: true,
        message: "Voy a cambiar el DNS",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        withdrawnAt: null,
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
      referredMessage: null,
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

  test("a withdrawn notice shows when", async () => {
    const withdrawnAt = new Date(NOW.getTime() + HOUR)
    fakeDb.queue(
      "select",
      [
        {
          notice: noticeRow({ id: "notice-1", withdrawnAt }),
          organization: { slug: "acme", name: "Acme" },
          referredMessage: null,
        },
      ],
      []
    )

    const result = await noticeHandler.listSent({
      context,
      input: { limit: 20 },
    })

    expect(result.notices[0]?.withdrawnAt).toBe(withdrawnAt.toISOString())
  })

  test("an API key may list, so an agent sees what it sent", async () => {
    fakeDb.queue("select", [])

    const result = await call(
      noticeRouter.listSent,
      { limit: 20 },
      { context: apiKeyContext() }
    )

    expect(result).toEqual({ notices: [], nextCursor: null })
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
        referredMessage: null,
      },
    ])

    const result = await noticeHandler.listReceived({
      context,
      input: { limit: 20 },
    })

    expect(result.notices).toEqual([
      {
        id: "notice-1",
        kind: "notice",
        refersTo: null,
        organization: { slug: "acme", name: "Acme" },
        resource: null,
        level: "info",
        startsAt: null,
        endsAt: null,
        wholeOrganization: true,
        message: "Voy a cambiar el DNS",
        createdAt: NOW.toISOString(),
        expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
        withdrawnAt: null,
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

const NOTICE_ID = "00000000-0000-4000-8000-0000000000c1"

describe("notice.withdraw", () => {
  const own = {
    id: NOTICE_ID,
    kind: "notice",
    organizationId: "org-acme",
    resourceKind: null,
    resourceId: null,
    resourceName: null,
    withdrawnAt: null,
  }

  test("withdraws it and sends the withdrawal to those who had taken it", async () => {
    fakeDb.queue("select", [own])
    fakeDb.queue("update", [{ id: NOTICE_ID }])
    fakeDb.queue("select", [
      { id: "user-luis", name: "Luis", takenAt: NOW },
      { id: "user-marta", name: "Marta", takenAt: null },
    ])
    fakeDb.queue("insert", [{ id: "notice-w" }], undefined)

    const result = await noticeHandler.withdraw({
      context,
      input: { id: NOTICE_ID, message: "Era mañana" },
    })

    expect(result).toEqual({
      id: NOTICE_ID,
      withdrawnAt: NOW.toISOString(),
      informed: ["Luis"],
      stopped: ["Marta"],
    })
    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("expected the update")
    expect(stepArgs(update, "set")[0]).toEqual({ withdrawnAt: NOW })
    const [withdrawal, recipients] = fakeDb.calls("insert")
    if (!withdrawal || !recipients) throw new Error("expected two inserts")
    expect(stepArgs(withdrawal, "values")[0]).toMatchObject({
      senderId: SENDER_ID,
      organizationId: "org-acme",
      kind: "withdrawal",
      refersToId: NOTICE_ID,
      message: "Era mañana",
      wholeOrganization: false,
      expiresAt: new Date(NOW.getTime() + DAY),
    })
    expect(stepArgs(recipients, "values")[0]).toEqual([
      { noticeId: "notice-w", userId: "user-luis" },
    ])
    expect(fakeDb.calls("transaction")).toHaveLength(1)
    // Those who had taken it and those who no longer will.
    expect(liveCalls.published).toEqual([
      { users: [SENDER_ID, "user-luis", "user-marta"], topics: ["notices"] },
    ])
  })

  test("nobody had taken it: no withdrawal, empty reason allowed", async () => {
    fakeDb.queue("select", [own])
    fakeDb.queue("update", [{ id: NOTICE_ID }])
    fakeDb.queue("select", [{ id: "user-luis", name: "Luis", takenAt: null }])

    const result = await noticeHandler.withdraw({
      context,
      input: { id: NOTICE_ID },
    })

    expect(result.informed).toEqual([])
    expect(result.stopped).toEqual(["Luis"])
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a notice that isn't the caller's is NOT_FOUND and nothing changes", async () => {
    fakeDb.queue("select", [])

    await expectErrorCode(
      noticeHandler.withdraw({ context, input: { id: NOTICE_ID } }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a withdrawal can't be withdrawn: CONFLICT", async () => {
    fakeDb.queue("select", [{ ...own, kind: "withdrawal" }])

    await expectErrorCode(
      noticeHandler.withdraw({ context, input: { id: NOTICE_ID } }),
      "CONFLICT"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("an already withdrawn notice is CONFLICT", async () => {
    fakeDb.queue("select", [{ ...own, withdrawnAt: NOW }])

    await expectErrorCode(
      noticeHandler.withdraw({ context, input: { id: NOTICE_ID } }),
      "CONFLICT"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("losing the race to another withdraw is CONFLICT, nothing sent", async () => {
    fakeDb.queue("select", [own])
    fakeDb.queue("update", [])

    await expectErrorCode(
      noticeHandler.withdraw({ context, input: { id: NOTICE_ID } }),
      "CONFLICT"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("an API key may withdraw", async () => {
    fakeDb.queue("select", [own])
    fakeDb.queue("update", [{ id: NOTICE_ID }])
    fakeDb.queue("select", [])

    const result = await call(
      noticeRouter.withdraw,
      { id: NOTICE_ID },
      { context: apiKeyContext() }
    )

    expect(result.id).toBe(NOTICE_ID)
  })
})

describe("notice.reply", () => {
  const received = {
    id: NOTICE_ID,
    kind: "notice",
    senderId: "user-luis",
    senderName: "Luis",
    organizationId: "org-acme",
    organization: { slug: "acme", name: "Acme" },
    resourceKind: null,
    resourceId: null,
    resourceName: null,
    recipientMembershipId: "member-ana",
    senderMembershipId: "member-luis",
  }

  test("sends a reply to the notice's sender alone, linked to it", async () => {
    fakeDb.queue("select", [received])
    fakeDb.queue("insert", [{ id: "notice-r" }], undefined)

    const result = await noticeHandler.reply({
      context,
      input: { id: NOTICE_ID, message: "Ok, espero", expiresInHours: 2 },
    })

    expect(result).toEqual({
      id: "notice-r",
      organization: { slug: "acme", name: "Acme" },
      resource: null,
      recipient: "Luis",
      expiresAt: new Date(NOW.getTime() + 2 * HOUR).toISOString(),
    })
    const [reply, recipients] = fakeDb.calls("insert")
    if (!reply || !recipients) throw new Error("expected two inserts")
    expect(stepArgs(reply, "values")[0]).toMatchObject({
      senderId: SENDER_ID,
      organizationId: "org-acme",
      kind: "reply",
      refersToId: NOTICE_ID,
      message: "Ok, espero",
      wholeOrganization: false,
    })
    expect(stepArgs(recipients, "values")[0]).toEqual([
      { noticeId: "notice-r", userId: "user-luis" },
    ])
    expect(liveCalls.published).toEqual([
      { users: [SENDER_ID, "user-luis"], topics: ["notices"] },
    ])
  })

  test("a notice not addressed to the caller is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("select", [])

    await expectErrorCode(
      noticeHandler.reply({
        context,
        input: { id: NOTICE_ID, message: "Ok", expiresInHours: 24 },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a notice in an organization the key doesn't reach is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("select", [received])

    await expectErrorCode(
      noticeHandler.reply({
        context: apiKeyContext(
          limitedScope({
            organizations: ["org-other"],
            permissions: ["notices:send"],
          })
        ),
        input: { id: NOTICE_ID, message: "Ok", expiresInHours: 24 },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a withdrawal can't be answered: CONFLICT", async () => {
    fakeDb.queue("select", [{ ...received, kind: "withdrawal" }])

    await expectErrorCode(
      noticeHandler.reply({
        context,
        input: { id: NOTICE_ID, message: "Ok", expiresInHours: 24 },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a sender who left the organization is CONFLICT naming them", async () => {
    fakeDb.queue("select", [{ ...received, senderMembershipId: null }])

    const message = await rejectedMessage(
      noticeHandler.reply({
        context,
        input: { id: NOTICE_ID, message: "Ok", expiresInHours: 24 },
      }),
      "CONFLICT"
    )
    expect(message).toContain("Luis")
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("notice.send about a resource", () => {
  const infra = { id: "group-infra", name: "infra", userId: "user-luis" }
  const pepe = { id: "user-pepe", name: "Pepe", email: "pepe@casa.test" }

  /** Ana's view of Luis's group: found, its organizations' members, its owner. */
  function queueGroup(sharing = [ana, marta, pepe, luis]) {
    fakeDb.queue("query.sshServerGroup.findFirst", infra)
    fakeDb.queue("select", sharing, [luis])
  }

  test("reaches everyone who can use it, across organizations, without one", async () => {
    queueGroup()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)

    const result = await noticeHandler.send({
      context,
      input: sendInput({ resource: { kind: "ssh_group", name: "infra" } }),
    })

    expect(result).toMatchObject({
      organization: null,
      resource: { kind: "ssh_group", name: "infra" },
      wholeOrganization: true,
      recipients: ["Luis", "Marta", "Pepe"],
    })
    const [created] = fakeDb.calls("insert")
    if (!created) throw new Error("expected the insert")
    expect(stepArgs(created, "values")[0]).toMatchObject({
      organizationId: null,
      resourceKind: "ssh_group",
      resourceId: "group-infra",
      resourceName: "infra",
    })
  })

  test("named recipients must be among those who can use it", async () => {
    queueGroup([ana, luis])

    const message = await rejectedMessage(
      noticeHandler.send({
        context,
        input: sendInput({
          resource: { kind: "ssh_group", name: "infra" },
          to: ["marta"],
        }),
      }),
      "BAD_REQUEST"
    )
    expect(message).toContain("«marta»")
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a resource the sender can't use is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", undefined)

    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({ resource: { kind: "ssh_group", name: "secreto" } }),
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a resource and an organization together are BAD_REQUEST", async () => {
    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({
          organization: "acme",
          resource: { kind: "ssh_group", name: "infra" },
        }),
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("select")).toEqual([])
  })
})

describe("notice.send window and level", () => {
  test("a window's end is the expiry, and the level is stored", async () => {
    queueOrganization()
    fakeDb.queue("insert", [{ id: "notice-1" }], undefined)
    const startsAt = new Date(NOW.getTime() + 2 * HOUR)
    const endsAt = new Date(NOW.getTime() + 3 * HOUR)

    const result = await noticeHandler.send({
      context,
      input: sendInput({
        level: "urgent",
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      }),
    })

    expect(result.expiresAt).toBe(endsAt.toISOString())
    const [created] = fakeDb.calls("insert")
    if (!created) throw new Error("expected the insert")
    expect(stepArgs(created, "values")[0]).toMatchObject({
      level: "urgent",
      startsAt,
      endsAt,
      expiresAt: endsAt,
    })
  })

  test("an end already past is BAD_REQUEST before reading anything", async () => {
    await expectErrorCode(
      noticeHandler.send({
        context,
        input: sendInput({
          endsAt: new Date(NOW.getTime() - HOUR).toISOString(),
        }),
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("select")).toEqual([])
  })
})

describe("notice.about", () => {
  const notice = noticeRow({
    id: "notice-1",
    senderId: "user-luis",
    organizationId: null,
    resourceKind: "ssh_group",
    resourceId: "group-infra",
    resourceName: "infra",
  })

  test("the notices in force about the resource, most urgent first", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", {
      id: "group-infra",
      name: "infra",
      userId: SENDER_ID,
    })
    fakeDb.queue("select", [
      { notice, senderName: "Luis" },
      {
        notice: { ...notice, id: "notice-2", level: "urgent" },
        senderName: "Marta",
      },
    ])

    const result = await noticeHandler.about({
      context,
      input: { kind: "ssh_group", name: "infra" },
    })

    expect(result.notices.map((each) => each.id)).toEqual([
      "notice-2",
      "notice-1",
    ])
    expect(result.notices[1]).toEqual({
      id: "notice-1",
      resource: { kind: "ssh_group", name: "infra" },
      sender: { name: "Luis" },
      level: "info",
      startsAt: null,
      endsAt: null,
      message: "Voy a cambiar el DNS",
      createdAt: NOW.toISOString(),
      expiresAt: new Date(NOW.getTime() + DAY).toISOString(),
    })
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a resource the caller can't use answers none without reading notices", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", undefined)

    const result = await noticeHandler.about({
      context,
      input: { kind: "ssh_group", name: "otro" },
    })

    expect(result).toEqual({ notices: [] })
    expect(fakeDb.calls("select")).toEqual([])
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
