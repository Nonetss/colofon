import { describe, expect, test } from "bun:test"
import { ORPCError } from "@orpc/server"
import { text } from "#tests/v1/mcp/tools/helpers"
import {
  type NoticeClient,
  noticesTool,
  notifyTool,
} from "#v1/mcp/tools/notices"

type Sent = Awaited<ReturnType<NoticeClient["send"]>>
type Taken = Awaited<ReturnType<NoticeClient["take"]>>

const sent: Sent = {
  id: "notice-1",
  organization: { slug: "acme", name: "Acme" },
  wholeOrganization: true,
  recipients: ["Luis", "Marta"],
  expiresAt: "2026-12-01T09:42:00.000Z",
}

const pending: Taken = {
  notices: [
    {
      id: "notice-1",
      organization: { slug: "acme", name: "Acme" },
      wholeOrganization: true,
      message: "Voy a cambiar el DNS",
      createdAt: "2026-11-30T09:42:00.000Z",
      expiresAt: "2026-12-01T09:42:00.000Z",
      sender: { name: "Ana" },
    },
  ],
}

/** A client whose `send` answers or throws `outcome`, recording its inputs. */
function fakeNotice(
  outcome: Sent | ORPCError<string, unknown> | Error,
  taken: Taken = { notices: [] }
): { notice: NoticeClient; sends: unknown[]; takes: number[] } {
  const sends: unknown[] = []
  const takes: number[] = []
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
  }
  return { notice, sends, takes }
}

describe("notify", () => {
  test("names the recipients, the organization and the expiry", async () => {
    const { notice, sends } = fakeNotice(sent)
    const input = { message: "Voy a cambiar el DNS", organization: "acme" }

    const result = await notifyTool({ notice, input })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toContain(
      "Sent to Luis, Marta (acme, the whole organization)."
    )
    expect(text(result)).toContain("2026-12-01T09:42:00.000Z")
    expect(sends).toEqual([input])
  })

  test("a named-members notice says so", async () => {
    const { notice } = fakeNotice({ ...sent, wholeOrganization: false })

    const result = await notifyTool({ notice, input: { message: "x" } })

    expect(text(result)).toContain("(acme, named members)")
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
