import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test"
import {
  invitationRow,
  memberRow,
  organizationRow,
  userRow,
} from "@nonete/db/testing"
import { logger } from "@nonete/logger"
import { userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import {
  liveCalls,
  recordingLiveNotifier,
  resetLive,
  setLiveAudience,
} from "#tests/fixtures/live"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import type { LiveTopic } from "#v1/live/output"
import { myOrganizationHandler } from "#v1/my-organization/handler"

const context = userContext()
const USER_ID = "user-id"
const ORG_ID = "org-1"
const TOMORROW = new Date(Date.now() + 24 * 60 * 60 * 1000)
const orgTarget: LiveTarget = { kind: "organization", id: ORG_ID }
const MEMBERSHIP: LiveTopic[] = [
  "organizations",
  "ssh",
  "apis",
  "secrets",
  "repositories",
  "mcp-servers",
]

const ownMember = memberRow({ id: "member-own", userId: USER_ID })
const ownAdmin = memberRow({ id: "member-own", userId: USER_ID, role: "admin" })
const ownOwner = memberRow({ id: "member-own", userId: USER_ID, role: "owner" })
const otherMember = memberRow({ id: "member-luis", userId: "luis" })
const otherOwner = memberRow({
  id: "member-ana",
  userId: "ana",
  role: "owner",
})

const SEVEN_DELETES = Array.from({ length: 7 }, () => undefined)

/** How many deletes had run each time the audience was read. */
function deletesAtAudience(): number[] {
  const seen: number[] = []
  spyOn(recordingLiveNotifier, "audience").mockImplementation(
    async (targets) => {
      seen.push(fakeDb.calls("delete").length)
      liveCalls.audience.push(targets)
      return ["ana", "luis", USER_ID]
    }
  )
  return seen
}

beforeEach(() => {
  fakeDb.reset()
  resetLive()
})

afterEach(() => mock.restore())

describe("myOrganization.create", () => {
  test("tells the creator", async () => {
    fakeDb.queue("query.organization.findFirst", undefined)
    fakeDb.queue("insert", undefined, undefined)

    await myOrganizationHandler.create({
      context,
      input: { name: "Acme", slug: "acme" },
    })

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], topics: ["organizations"] },
    ])
  })
})

describe("myOrganization.update", () => {
  test("a rename reaches the organization's members", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("update", undefined)
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow({ name: "Otra" }),
      members: [ownOwner],
    })

    await myOrganizationHandler.update({
      context,
      input: { id: ORG_ID, name: "Otra" },
    })

    expect(liveCalls.published).toEqual([
      { targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a refused or empty update publishes nothing", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    await expectErrorCode(
      myOrganizationHandler.update({
        context,
        input: { id: ORG_ID, name: "Otra" },
      }),
      "FORBIDDEN"
    )
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow(),
      members: [ownOwner],
    })
    await myOrganizationHandler.update({ context, input: { id: ORG_ID } })

    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.delete", () => {
  test("the members read before the delete hear of it with what they can use", async () => {
    const seen = deletesAtAudience()
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("delete", undefined)

    await myOrganizationHandler.delete({ context, input: { id: ORG_ID } })

    expect(seen).toEqual([0])
    expect(liveCalls.audience).toEqual([[orgTarget]])
    expect(liveCalls.published).toEqual([
      { users: ["ana", "luis", USER_ID], topics: MEMBERSHIP },
    ])
  })

  test("the caller is told even when the members can't be read", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("delete", undefined)

    await myOrganizationHandler.delete({ context, input: { id: ORG_ID } })

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], topics: MEMBERSHIP },
    ])
  })

  test("a refused delete neither reads the members nor publishes", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)

    await expectErrorCode(
      myOrganizationHandler.delete({ context, input: { id: ORG_ID } }),
      "FORBIDDEN"
    )
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.leave", () => {
  test("whoever leaves and the members before it hear of it", async () => {
    const seen = deletesAtAudience()
    fakeDb.queue("query.member.findFirst", ownMember)
    fakeDb.queue("delete", ...SEVEN_DELETES)

    await myOrganizationHandler.leave({ context, input: { id: ORG_ID } })

    expect(seen).toEqual([0])
    expect(liveCalls.published).toEqual([
      { users: ["ana", "luis", USER_ID], topics: MEMBERSHIP },
    ])
  })

  test("the last owner can't leave and nothing is published", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("query.member.findMany", [ownOwner, otherMember])

    await expectErrorCode(
      myOrganizationHandler.leave({ context, input: { id: ORG_ID } }),
      "CONFLICT"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.invite", () => {
  const input = {
    organizationId: ORG_ID,
    email: "pablo@example.com",
    role: "member" as const,
  }

  test("the members and the invited account hear of it", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin, undefined)
    fakeDb.queue("query.user.findFirst", userRow({ id: "pablo" }))
    fakeDb.queue("query.invitation.findMany", [])
    fakeDb.queue("insert", [invitationRow({ expiresAt: TOMORROW })])

    await myOrganizationHandler.invite({ context, input })

    expect(liveCalls.published).toEqual([
      { users: ["pablo"], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("an email without an account reaches only the members", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("query.user.findFirst", undefined)
    fakeDb.queue("query.invitation.findMany", [])
    fakeDb.queue("insert", [invitationRow({ expiresAt: TOMORROW })])

    await myOrganizationHandler.invite({ context, input })

    expect(liveCalls.published).toEqual([
      { users: [], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a refused invitation publishes nothing", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)

    await expectErrorCode(
      myOrganizationHandler.invite({ context, input }),
      "FORBIDDEN"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.cancelInvitation", () => {
  test("the members and the invited account, found by email, hear of it", async () => {
    fakeDb.queue("query.invitation.findFirst", invitationRow())
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("update", undefined)
    fakeDb.queue("query.user.findFirst", userRow({ id: "pablo" }))

    await myOrganizationHandler.cancelInvitation({
      context,
      input: { id: "invitation-1" },
    })

    expect(liveCalls.published).toEqual([
      { users: ["pablo"], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a failed invitee lookup doesn't fail the cancel", async () => {
    fakeDb.queue("query.invitation.findFirst", invitationRow())
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("update", undefined)
    fakeDb.queueError("query.user.findFirst", new Error("connection lost"))
    const warn = spyOn(logger, "warn").mockImplementation(() => {})

    expect(
      await myOrganizationHandler.cancelInvitation({
        context,
        input: { id: "invitation-1" },
      })
    ).toEqual({ id: "invitation-1", success: true })
    expect(liveCalls.published).toEqual([
      { users: [], targets: [orgTarget], topics: ["organizations"] },
    ])
    expect(warn).toHaveBeenCalledTimes(1)
  })

  test("a refused cancel publishes nothing", async () => {
    fakeDb.queue("query.invitation.findFirst", invitationRow())
    fakeDb.queue("query.member.findFirst", ownMember)

    await expectErrorCode(
      myOrganizationHandler.cancelInvitation({
        context,
        input: { id: "invitation-1" },
      }),
      "FORBIDDEN"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.updateMemberRole", () => {
  const withUser = <Row extends object>(row: Row) => ({
    ...row,
    user: userRow({ name: "Luis" }),
  })

  test("a role change reaches the members with organizations only", async () => {
    fakeDb.queue("query.member.findFirst", withUser(otherMember), ownAdmin)
    fakeDb.queue("update", undefined)

    await myOrganizationHandler.updateMemberRole({
      context,
      input: { memberId: "member-luis", role: "admin" },
    })

    expect(liveCalls.published).toEqual([
      { targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a refused role change publishes nothing", async () => {
    fakeDb.queue("query.member.findFirst", withUser(otherOwner), ownAdmin)

    await expectErrorCode(
      myOrganizationHandler.updateMemberRole({
        context,
        input: { memberId: "member-ana", role: "member" },
      }),
      "FORBIDDEN"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("myOrganization.removeMember", () => {
  test("the removed member and the members before it hear of it", async () => {
    const seen = deletesAtAudience()
    fakeDb.queue("query.member.findFirst", otherMember, ownAdmin)
    fakeDb.queue("delete", ...SEVEN_DELETES)

    await myOrganizationHandler.removeMember({
      context,
      input: { memberId: "member-luis" },
    })

    expect(seen).toEqual([0])
    expect(liveCalls.published).toEqual([
      { users: ["ana", "luis", USER_ID], topics: MEMBERSHIP },
    ])
  })

  test("the removed member is told even when the members can't be read", async () => {
    setLiveAudience([])
    fakeDb.queue("query.member.findFirst", otherMember, ownAdmin)
    fakeDb.queue("delete", ...SEVEN_DELETES)

    await myOrganizationHandler.removeMember({
      context,
      input: { memberId: "member-luis" },
    })

    expect(liveCalls.published).toEqual([
      { users: ["luis"], topics: MEMBERSHIP },
    ])
  })

  test("a refused removal publishes nothing", async () => {
    fakeDb.queue("query.member.findFirst", otherOwner, ownAdmin)

    await expectErrorCode(
      myOrganizationHandler.removeMember({
        context,
        input: { memberId: "member-ana" },
      }),
      "FORBIDDEN"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("invitations addressed to the caller", () => {
  const mine = invitationRow({
    email: "user@example.com",
    expiresAt: TOMORROW,
  })

  test("joining reaches the caller and the members with what they can use", async () => {
    fakeDb.queue("query.invitation.findFirst", mine)
    fakeDb.queue("query.member.findFirst", undefined)
    fakeDb.queue("insert", undefined)
    fakeDb.queue("update", undefined)
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow(),
      members: [otherOwner, ownMember],
    })

    await myOrganizationHandler.acceptInvitation({
      context,
      input: { id: mine.id },
    })

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], targets: [orgTarget], topics: MEMBERSHIP },
    ])
  })

  test("accepting as an existing member changes only the organizations", async () => {
    fakeDb.queue("query.invitation.findFirst", mine)
    fakeDb.queue("query.member.findFirst", ownMember)
    fakeDb.queue("update", undefined)
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow(),
      members: [otherOwner, ownMember],
    })

    await myOrganizationHandler.acceptInvitation({
      context,
      input: { id: mine.id },
    })

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("declining reaches the caller and the members", async () => {
    fakeDb.queue("query.invitation.findFirst", mine)
    fakeDb.queue("update", undefined)

    await myOrganizationHandler.rejectInvitation({
      context,
      input: { id: mine.id },
    })

    expect(liveCalls.published).toEqual([
      { users: [USER_ID], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("an invitation that isn't the caller's publishes nothing", async () => {
    fakeDb.queue("query.invitation.findFirst", undefined)

    await expectErrorCode(
      myOrganizationHandler.acceptInvitation({
        context,
        input: { id: "nada" },
      }),
      "NOT_FOUND"
    )
    fakeDb.queue("query.invitation.findFirst", undefined)
    await expectErrorCode(
      myOrganizationHandler.rejectInvitation({
        context,
        input: { id: "nada" },
      }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})
