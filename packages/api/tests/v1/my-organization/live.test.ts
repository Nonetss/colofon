import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from "bun:test"
import { memberRow, organizationRow, userRow } from "@nonete/db/testing"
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

describe("myOrganization.addMember", () => {
  const input = {
    organizationId: ORG_ID,
    userId: "pablo",
    role: "member" as const,
  }

  test("the members and the new one hear of it, with what they can use", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin, undefined)
    fakeDb.queue("query.user.findFirst", userRow({ id: "pablo" }))
    fakeDb.queue("insert", [memberRow({ id: "member-pablo", userId: "pablo" })])

    await myOrganizationHandler.addMember({ context, input })

    expect(liveCalls.published).toEqual([
      { users: ["pablo"], targets: [orgTarget], topics: MEMBERSHIP },
    ])
  })

  test("a refused addition publishes nothing", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)

    await expectErrorCode(
      myOrganizationHandler.addMember({ context, input }),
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
