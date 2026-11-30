import { afterEach, describe, expect, setSystemTime, test } from "bun:test"
import { ORPCError } from "@orpc/server"
import { text } from "#tests/v1/mcp/tools/helpers"
import {
  type NoticeClient,
  noticeReplyTool,
  noticesSentTool,
  noticesTool,
  noticeWithdrawTool,
  notifyTool,
} from "#v1/mcp/tools/notices"

type Sent = Awaited<ReturnType<NoticeClient["send"]>>
type Taken = Awaited<ReturnType<NoticeClient["take"]>>
type SentPage = Awaited<ReturnType<NoticeClient["listSent"]>>

const sent: Sent = {
  id: "notice-1",
  dryRun: false,
  organization: { slug: "acme", name: "Acme" },
  resource: null,
  wholeOrganization: true,
  recipients: ["Luis", "Marta"],
  expiresAt: "2026-12-01T09:42:00.000Z",
}

const pending: Taken = {
  notices: [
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
      createdAt: "2026-11-30T09:42:00.000Z",
      expiresAt: "2026-12-01T09:42:00.000Z",
      sender: { name: "Ana" },
    },
  ],
}

const noSent: SentPage = { notices: [], nextCursor: null }

/** A refusal of `v1.notice`, as the client throws it. */
function refused(code: string, message: string) {
  return new ORPCError(code, { message })
}

/**
 * A client whose `send`, `reply` and `withdraw` answer or throw `outcome`
 * (`send` only when it is a send), recording their inputs.
 */
function fakeNotice(
  outcome: Sent | ORPCError<string, unknown> | Error,
  taken: Taken = { notices: [] },
  sentPage: SentPage = noSent
): {
  notice: NoticeClient
  sends: unknown[]
  takes: number[]
  replies: unknown[]
  withdrawals: unknown[]
} {
  const sends: unknown[] = []
  const takes: number[] = []
  const replies: unknown[] = []
  const withdrawals: unknown[] = []
  const notice: NoticeClient = {
    send: async (input) => {
      sends.push(input)
      if (outcome instanceof Error) throw outcome
      return outcome
    },
    take: async () => {
      takes.push(1)
      return taken
    },
    listSent: async () => sentPage,
    about: async () => ({ notices: [] }),
    reply: async (input) => {
      replies.push(input)
      if (outcome instanceof Error) throw outcome
      return {
        id: "notice-2",
        organization: { slug: "acme", name: "Acme" },
        resource: null,
        recipient: "Ana",
        expiresAt: "2026-12-01T10:00:00.000Z",
      }
    },
    withdraw: async (input) => {
      withdrawals.push(input)
      if (outcome instanceof Error) throw outcome
      return {
        id: "notice-1",
        withdrawnAt: "2026-11-30T10:00:00.000Z",
        informed: ["Luis"],
        stopped: ["Marta"],
      }
    },
  }
  return { notice, sends, takes, replies, withdrawals }
}

afterEach(() => setSystemTime())

describe("notify", () => {
  test("names the recipients, the organization and the expiry", async () => {
    const { notice, sends } = fakeNotice(sent)
    const input = { message: "Voy a cambiar el DNS", organization: "acme" }

    const result = await notifyTool({ notice, input })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toContain(
      "Sent to Luis, Marta (acme, the whole organization), id notice-1."
    )
    expect(text(result)).toContain("2026-12-01T09:42:00.000Z")
    expect(sends).toEqual([input])
  })

  test("a notice about a resource names it and its audience", async () => {
    const { notice } = fakeNotice({
      ...sent,
      organization: null,
      resource: { kind: "ssh_server", name: "proxmox-1" },
    })

    const result = await notifyTool({ notice, input: { message: "x" } })

    expect(text(result)).toContain(
      "Sent to Luis, Marta (about server proxmox-1, everyone who can use it), id notice-1."
    )
  })

  test("a named-members notice says so", async () => {
    const { notice } = fakeNotice({ ...sent, wholeOrganization: false })

    const result = await notifyTool({ notice, input: { message: "x" } })

    expect(text(result)).toContain("(acme, named members)")
  })

  test("a dry run names who would receive it and says nothing was sent", async () => {
    const { notice } = fakeNotice({ ...sent, id: null, dryRun: true })

    const result = await notifyTool({
      notice,
      input: { message: "x", dryRun: true },
    })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toContain("Dry run, nothing was sent")
    expect(text(result)).toContain("Luis, Marta")
  })

  test("a refusal is a tool error carrying the procedure's reason", async () => {
    const refusal = new ORPCError("BAD_REQUEST", {
      message: "«pepe» no es miembro. Miembros: Luis <luis@acme.test>",
    })
    const { notice } = fakeNotice(refusal)

    const result = await notifyTool({ notice, input: { message: "x" } })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("Luis <luis@acme.test>")
  })

  test("an unknown organization is a tool error", async () => {
    const refusal = new ORPCError("NOT_FOUND", {
      message: "No perteneces a la organización otra. Las tuyas: acme",
    })
    const { notice } = fakeNotice(refusal)

    const result = await notifyTool({
      notice,
      input: { message: "x", organization: "otra" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("Las tuyas: acme")
  })

  test("any other failure is rethrown", async () => {
    const { notice } = fakeNotice(new Error("boom"))

    await expect(
      notifyTool({ notice, input: { message: "x" } })
    ).rejects.toThrow("boom")
  })
})

describe("notices", () => {
  test("nothing pending says so, with empty structured content", async () => {
    const { notice, takes } = fakeNotice(sent)

    const result = await noticesTool({ notice })

    expect(text(result)).toBe("No pending notices.")
    expect(result.structuredContent).toEqual({ notices: [] })
    expect(takes).toHaveLength(1)
  })

  test("pending notices come as the hook's text and as structured content", async () => {
    const { notice } = fakeNotice(sent, pending)

    const result = await noticesTool({ notice })

    expect(text(result)).toContain("Notices from your colleagues")
    expect(text(result)).toContain("From Ana (acme, to the whole organization)")
    expect(result.structuredContent).toEqual(pending)
  })
})

describe("notice_reply", () => {
  test("names the recipient and the expiry, passing the input on", async () => {
    const { notice, replies } = fakeNotice(sent)
    const input = { id: "notice-1", message: "Ok, espero" }

    const result = await noticeReplyTool({ notice, input })

    expect(text(result)).toContain("Reply sent to Ana (acme), id notice-2")
    expect(replies).toEqual([input])
  })

  test("a refusal is a tool error carrying the reason", async () => {
    const { notice } = fakeNotice(
      refused("CONFLICT", "Ana ya no pertenece a la organización")
    )

    const result = await noticeReplyTool({
      notice,
      input: { id: "notice-1", message: "Ok" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("Ana ya no pertenece a la organización")
  })
})

describe("notice_withdraw", () => {
  test("names who gets the withdrawal and who no longer gets the notice", async () => {
    const { notice, withdrawals } = fakeNotice(sent)
    const input = { id: "notice-1", message: "Era mañana" }

    const result = await noticeWithdrawTool({ notice, input })

    expect(text(result)).toContain("Notice notice-1 withdrawn.")
    expect(text(result)).toContain("Luis had received it")
    expect(text(result)).toContain("Marta had not received it")
    expect(withdrawals).toEqual([input])
  })

  test("a notice that isn't the user's is a tool error", async () => {
    const { notice } = fakeNotice(refused("NOT_FOUND", "Aviso no encontrado"))

    const result = await noticeWithdrawTool({
      notice,
      input: { id: "notice-9" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("Aviso no encontrado")
  })

  test("any other failure is rethrown", async () => {
    const { notice } = fakeNotice(new Error("boom"))

    await expect(
      noticeWithdrawTool({ notice, input: { id: "notice-1" } })
    ).rejects.toThrow("boom")
  })
})

describe("notices_sent", () => {
  const page: SentPage = {
    notices: [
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
        createdAt: "2026-11-30T09:42:00.000Z",
        expiresAt: "2026-12-01T09:42:00.000Z",
        withdrawnAt: null,
        recipients: [
          {
            name: "Luis",
            email: "luis@acme.test",
            takenAt: "2026-11-30T09:50:00.000Z",
          },
          { name: "Marta", email: "marta@acme.test", takenAt: null },
        ],
      },
    ],
    nextCursor: "cursor-1",
  }

  test("each notice with its id, state and who received it", async () => {
    setSystemTime(new Date("2026-11-30T12:00:00.000Z"))
    const { notice } = fakeNotice(sent, undefined, page)

    const result = await noticesSentTool({ notice, input: {} })

    expect(text(result)).toContain(
      "- id notice-1, acme, 2026-11-30T09:42:00.000Z, until 2026-12-01T09:42:00.000Z: Voy a cambiar el DNS"
    )
    expect(text(result)).toContain(
      "To: Luis (received 2026-11-30T09:50:00.000Z), Marta (not received)"
    )
    expect(text(result)).toContain("More with `cursor` cursor-1.")
    expect(result.structuredContent).toEqual(page)
  })

  test("an expired notice and a withdrawn reply say so", async () => {
    setSystemTime(new Date("2026-12-02T00:00:00.000Z"))
    const [first] = page.notices
    if (!first) throw new Error("expected a notice")
    const reply: SentPage["notices"][number] = {
      ...first,
      id: "notice-2",
      kind: "reply",
      refersTo: { message: "¿Cambias el DNS?\nDime" },
      withdrawnAt: "2026-11-30T10:00:00.000Z",
    }
    const { notice } = fakeNotice(sent, undefined, {
      notices: [first, reply],
      nextCursor: null,
    })

    const result = await noticesSentTool({ notice, input: {} })

    expect(text(result)).toContain("acme, 2026-11-30T09:42:00.000Z, expired:")
    expect(text(result)).toContain(
      "withdrawn 2026-11-30T10:00:00.000Z, a reply to «¿Cambias el DNS?»"
    )
  })

  test("nothing sent says so", async () => {
    const { notice } = fakeNotice(sent)

    const result = await noticesSentTool({ notice, input: {} })

    expect(text(result)).toBe("No notices sent in the last 30 days.")
  })
})
