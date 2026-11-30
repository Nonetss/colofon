import { beforeEach, describe, expect, test } from "bun:test"
import {
  invitationRow,
  memberRow,
  organizationRow,
  stepArgs,
  userRow,
} from "@nonete/db/testing"
import { userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import type { LiveTopic } from "#v1/live/output"
import { organizationHandler } from "#v1/organization/handler"

const ORG = "org-1"
const orgTarget: LiveTarget = { kind: "organization", id: ORG }
const MEMBERSHIP: LiveTopic[] = [
  "organizations",
  "ssh",
  "apis",
  "secrets",
  "repositories",
  "mcp-servers",
]

beforeEach(() => {
  fakeDb.reset()
  resetLive()
})

describe("organization.update", () => {
  test("a rename reaches the organization's members", async () => {
    fakeDb.queue("update", [organizationRow({ name: "Otra" })])
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow({ name: "Otra" }),
      members: [],
      teams: [],
    })

    await organizationHandler.update({ input: { id: ORG, name: "Otra" } })

    expect(liveCalls.published).toEqual([
      { targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a missing organization is NOT_FOUND and nothing is published", async () => {
    fakeDb.queue("update", [])

    await expectErrorCode(
      organizationHandler.update({ input: { id: "missing", name: "Otra" } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("organization.delete", () => {
  test("the members read before the delete hear of it with what they can use", async () => {
    setLiveAudience(["ana", "luis"])
    fakeDb.queue("delete", undefined)

    await organizationHandler.delete({ input: { id: ORG } })

    expect(liveCalls.audience).toEqual([[orgTarget]])
    expect(liveCalls.published).toEqual([
      { users: ["ana", "luis"], topics: MEMBERSHIP },
    ])
  })
})

describe("organization.addMember", () => {
  test("the new member and the members hear of it with what they can use", async () => {
    fakeDb.queue("query.member.findFirst", undefined)
    fakeDb.queue("insert", [memberRow({ userId: "pepe" })])
    fakeDb.queue("query.member.findFirst", {
      ...memberRow({ userId: "pepe" }),
      user: userRow({ id: "pepe" }),
    })

    await organizationHandler.addMember({
      input: { organizationId: ORG, userId: "pepe", role: "member" },
    })

    expect(liveCalls.published).toEqual([
      { users: ["pepe"], targets: [orgTarget], topics: MEMBERSHIP },
    ])
  })

  test("an existing member is CONFLICT and nothing is published", async () => {
    fakeDb.queue("query.member.findFirst", memberRow())

    await expectErrorCode(
      organizationHandler.addMember({
        input: { organizationId: ORG, userId: "user-1", role: "member" },
      }),
      "CONFLICT"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("organization.updateMemberRole", () => {
  test("a role change reaches the members with organizations only", async () => {
    fakeDb.queue("query.member.findFirst", memberRow())
    fakeDb.queue("update", [memberRow({ role: "admin" })])
    fakeDb.queue("query.member.findFirst", {
      ...memberRow({ role: "admin" }),
      user: userRow(),
    })

    await organizationHandler.updateMemberRole({
      input: { memberId: "member-1", role: "admin" },
    })

    expect(liveCalls.published).toEqual([
      { targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a missing member is NOT_FOUND and nothing is published", async () => {
    fakeDb.queue("query.member.findFirst", undefined)

    await expectErrorCode(
      organizationHandler.updateMemberRole({
        input: { memberId: "missing", role: "admin" },
      }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("organization.removeMember", () => {
  test("the removed member and the remaining members hear of it", async () => {
    fakeDb.queue("delete", [memberRow({ userId: "luis" })])

    await organizationHandler.removeMember({ input: { memberId: "member-1" } })

    expect(liveCalls.published).toEqual([
      { users: ["luis"], targets: [orgTarget], topics: MEMBERSHIP },
    ])
  })

  test("a member already gone publishes nothing", async () => {
    fakeDb.queue("delete", [])

    expect(
      await organizationHandler.removeMember({ input: { memberId: "gone" } })
    ).toEqual({ id: "gone", success: true })
    expect(liveCalls.published).toEqual([])
  })
})

describe("organization invitations", () => {
  const invitation = invitationRow({ email: "pepe@example.com" })

  test("an invitation reaches the members and the invited account", async () => {
    fakeDb.queue("insert", [invitation])
    fakeDb.queue("query.user.findFirst", userRow({ id: "pepe" }))

    await organizationHandler.createInvitation({
      context: userContext(),
      input: { organizationId: ORG, email: "pepe@example.com", role: "member" },
    })

    const [lookup] = fakeDb.calls("query.user.findFirst")
    if (!lookup) throw new Error("no lookup recorded")
    expect(stepArgs(lookup, "findFirst")[0]).toEqual({
      where: { email: "pepe@example.com" },
    })
    expect(liveCalls.published).toEqual([
      { users: ["pepe"], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("a refused invitation publishes nothing", async () => {
    fakeDb.queue("query.organizationRole.findFirst", undefined)

    await expectErrorCode(
      organizationHandler.createInvitation({
        context: userContext(),
        input: {
          organizationId: ORG,
          email: "pepe@example.com",
          role: "wizard",
        },
      }),
      "BAD_REQUEST"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("a cancel reaches the members and the invited account", async () => {
    fakeDb.queue("update", [{ ...invitation, status: "canceled" }])
    fakeDb.queue("query.user.findFirst", undefined)

    await organizationHandler.cancelInvitation({
      input: { id: invitation.id },
    })

    expect(liveCalls.published).toEqual([
      { users: [], targets: [orgTarget], topics: ["organizations"] },
    ])
  })

  test("cancelling a missing invitation publishes nothing", async () => {
    fakeDb.queue("update", [])

    await organizationHandler.cancelInvitation({ input: { id: "missing" } })

    expect(liveCalls.published).toEqual([])
  })
})
