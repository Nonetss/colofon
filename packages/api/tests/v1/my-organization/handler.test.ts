import { beforeEach, describe, expect, test } from "bun:test"
import {
  memberRow,
  organizationRow,
  stepArgs,
  userRow,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import {
  adminContext,
  anonymousContext,
  apiKeyContext,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { expectErrorCode } from "#tests/fixtures/errors"
import {
  canManageMembers,
  myOrganizationHandler,
  roleOf,
} from "#v1/my-organization/handler"
import { myOrganizationInput } from "#v1/my-organization/input"
import { myOrganizationRouter } from "#v1/my-organization/router"

const context = userContext()
const USER_ID = "user-id"
const ORG_ID = "org-1"

const ownMember = memberRow({ id: "member-own", userId: USER_ID })
const ownAdmin = memberRow({ id: "member-own", userId: USER_ID, role: "admin" })
const ownOwner = memberRow({ id: "member-own", userId: USER_ID, role: "owner" })
const otherMember = memberRow({ id: "member-luis", userId: "luis" })
const otherOwner = memberRow({
  id: "member-ana",
  userId: "ana",
  role: "owner",
})

/** The first value a recorded write's `step` received. */
function firstArg(op: "insert" | "update" | "delete", step: string, at = 0) {
  const recorded = fakeDb.calls(op)[at]
  if (!recorded) throw new Error(`no ${op} recorded`)
  return stepArgs(recorded, step)[0]
}

function noWrites() {
  expect(fakeDb.calls("insert")).toEqual([])
  expect(fakeDb.calls("update")).toEqual([])
  expect(fakeDb.calls("delete")).toEqual([])
}

beforeEach(() => {
  fakeDb.reset()
})

describe("roles", () => {
  test("the most powerful built-in role wins, and a custom one counts as member", () => {
    expect(roleOf("owner")).toBe("owner")
    expect(roleOf("member,admin")).toBe("admin")
    expect(roleOf("admin, owner")).toBe("owner")
    expect(roleOf("editor")).toBe("member")
    expect(roleOf(null)).toBe("member")
  })

  test("owners and admins manage members, members don't", () => {
    expect(canManageMembers("owner")).toBe(true)
    expect(canManageMembers("admin")).toBe(true)
    expect(canManageMembers("member")).toBe(false)
  })
})

describe("access", () => {
  test("without a session it is UNAUTHORIZED, and with an API key FORBIDDEN", async () => {
    await expectErrorCode(
      call(myOrganizationRouter.list, undefined, {
        context: anonymousContext(),
      }),
      "UNAUTHORIZED"
    )
    await expectErrorCode(
      call(myOrganizationRouter.list, undefined, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("an organization the caller doesn't belong to is NOT_FOUND", async () => {
    for (const run of [
      () => myOrganizationHandler.get({ context, input: { id: ORG_ID } }),
      () =>
        myOrganizationHandler.update({
          context,
          input: { id: ORG_ID, name: "Otra" },
        }),
      () => myOrganizationHandler.delete({ context, input: { id: ORG_ID } }),
      () => myOrganizationHandler.leave({ context, input: { id: ORG_ID } }),
    ]) {
      fakeDb.queue("query.member.findFirst", undefined)
      await expectErrorCode(run(), "NOT_FOUND")
    }
    noWrites()
  })
})

describe("myOrganization.list", () => {
  test("lists the caller's organizations by name with their role and member count", async () => {
    fakeDb.queue("query.member.findMany", [
      {
        ...memberRow({ role: "member" }),
        organization: {
          ...organizationRow({ id: "org-z", name: "Zeta", slug: "zeta" }),
          members: [memberRow(), memberRow({ id: "member-2" })],
        },
      },
      {
        ...memberRow({ role: "owner" }),
        organization: {
          ...organizationRow({ name: "Alfa", slug: "alfa" }),
          members: [memberRow()],
        },
      },
    ])

    const list = await myOrganizationHandler.list({ context })

    expect(
      list.map(({ slug, role, memberCount }) => [slug, role, memberCount])
    ).toEqual([
      ["alfa", "owner", 1],
      ["zeta", "member", 2],
    ])
    const [find] = fakeDb.calls("query.member.findMany")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findMany")[0]).toMatchObject({
      where: { userId: USER_ID },
    })
  })
})

describe("myOrganization.get", () => {
  const detail = {
    ...organizationRow(),
    members: [
      { ...ownMember, user: userRow({ id: USER_ID, name: "Yo" }) },
      { ...otherOwner, user: userRow({ id: "ana", name: "Ana" }) },
    ],
  }

  test("a member sees the members and can add no one", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)
    fakeDb.queue("query.organization.findFirst", detail)

    const answer = await myOrganizationHandler.get({
      context,
      input: { id: ORG_ID },
    })

    expect(answer.role).toBe("member")
    expect(
      answer.members.map((each) => [each.name, each.role, each.isCaller])
    ).toEqual([
      ["Ana", "owner", false],
      ["Yo", "member", true],
    ])
    expect(answer.addableRoles).toEqual([])
  })

  test("a global admin may add anyone with any role", async () => {
    fakeDb.queue("query.member.findFirst", { ...ownMember, userId: "admin-id" })
    fakeDb.queue("query.organization.findFirst", detail)

    const answer = await myOrganizationHandler.get({
      context: adminContext(),
      input: { id: ORG_ID },
    })

    expect(answer.addableRoles).toEqual(["owner", "admin", "member"])
  })

  test("an organization admin adds admins and members", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("query.organization.findFirst", detail)

    const answer = await myOrganizationHandler.get({
      context,
      input: { id: ORG_ID },
    })

    expect(answer.addableRoles).toEqual(["admin", "member"])
  })
})

describe("myOrganization.create", () => {
  test("a taken slug is CONFLICT and nothing is written", async () => {
    fakeDb.queue("query.organization.findFirst", organizationRow())

    await expectErrorCode(
      myOrganizationHandler.create({
        context,
        input: { name: "Acme", slug: "acme" },
      }),
      "CONFLICT"
    )
    noWrites()
  })

  test("creates the organization with the caller as its only owner", async () => {
    fakeDb.queue("query.organization.findFirst", undefined)
    fakeDb.queue("insert", undefined, undefined)

    const created = await myOrganizationHandler.create({
      context,
      input: { name: "Equipo docs", slug: "equipo-docs" },
    })

    expect(created).toMatchObject({
      name: "Equipo docs",
      slug: "equipo-docs",
      role: "owner",
      memberCount: 1,
    })
    expect(fakeDb.calls("transaction")).toHaveLength(1)
    expect(firstArg("insert", "values", 0)).toMatchObject({
      id: created.id,
      name: "Equipo docs",
      slug: "equipo-docs",
    })
    expect(firstArg("insert", "values", 1)).toMatchObject({
      organizationId: created.id,
      userId: USER_ID,
      role: "owner",
    })
  })

  test("the slug follows the organization slug rules", () => {
    expect(
      myOrganizationInput.create.safeParse({ name: "A", slug: "Mi Org" })
        .success
    ).toBe(false)
  })
})

describe("myOrganization.update and delete", () => {
  test("only an owner renames or deletes", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    await expectErrorCode(
      myOrganizationHandler.update({
        context,
        input: { id: ORG_ID, name: "Otra" },
      }),
      "FORBIDDEN"
    )
    fakeDb.queue("query.member.findFirst", ownAdmin)
    await expectErrorCode(
      myOrganizationHandler.delete({ context, input: { id: ORG_ID } }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("re-slugging to another organization's slug is CONFLICT", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue(
      "query.organization.findFirst",
      organizationRow({ id: "org-2", slug: "acme" })
    )

    await expectErrorCode(
      myOrganizationHandler.update({
        context,
        input: { id: ORG_ID, slug: "acme" },
      }),
      "CONFLICT"
    )
    noWrites()
  })

  test("an owner renames, keeping the slug", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("update", undefined)
    fakeDb.queue("query.organization.findFirst", {
      ...organizationRow({ name: "Otra" }),
      members: [ownOwner],
    })

    const answer = await myOrganizationHandler.update({
      context,
      input: { id: ORG_ID, name: "Otra" },
    })

    expect(firstArg("update", "set")).toEqual({
      name: "Otra",
      slug: undefined,
    })
    expect(answer).toMatchObject({ name: "Otra", role: "owner" })
  })

  test("an owner deletes it", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("delete", undefined)

    expect(
      await myOrganizationHandler.delete({ context, input: { id: ORG_ID } })
    ).toEqual({ id: ORG_ID, success: true })
    expect(fakeDb.calls("delete")).toHaveLength(1)
  })
})

describe("myOrganization.leave", () => {
  test("the last owner can't leave", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("query.member.findMany", [ownOwner, otherMember])

    await expectErrorCode(
      myOrganizationHandler.leave({ context, input: { id: ORG_ID } }),
      "CONFLICT"
    )
    noWrites()
  })

  test("an owner leaves when another owner stays", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("query.member.findMany", [ownOwner, otherOwner])
    fakeDb.queue(
      "delete",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    )

    await myOrganizationHandler.leave({ context, input: { id: ORG_ID } })

    expect(fakeDb.calls("delete")).toHaveLength(7)
  })

  test("a member leaves, and their repository, secret, hosted MCP server, SSH credential, SSH group and API shares with it end in the same transaction", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)
    fakeDb.queue(
      "delete",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    )

    expect(
      await myOrganizationHandler.leave({ context, input: { id: ORG_ID } })
    ).toEqual({ id: ORG_ID, success: true })
    expect(fakeDb.calls().map((each) => each.op)).toEqual([
      "query.member.findFirst",
      "transaction",
      "delete",
      "delete",
      "delete",
      "delete",
      "delete",
      "delete",
      "delete",
    ])
  })
})

describe("myOrganization.addMember", () => {
  const input = {
    organizationId: ORG_ID,
    userId: "pablo",
    role: "member" as const,
  }
  const pablo = userRow({ id: "pablo", name: "Pablo" })

  test("a member can't add anyone", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)

    await expectErrorCode(
      myOrganizationHandler.addMember({ context, input }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("an organization admin can't add an owner", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)

    await expectErrorCode(
      myOrganizationHandler.addMember({
        context,
        input: { ...input, role: "owner" },
      }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("an organization the caller doesn't belong to is NOT_FOUND", async () => {
    fakeDb.queue("query.member.findFirst", undefined)

    await expectErrorCode(
      myOrganizationHandler.addMember({ context: adminContext(), input }),
      "NOT_FOUND"
    )
    noWrites()
  })

  test("an unknown user is NOT_FOUND", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("query.user.findFirst", undefined)

    await expectErrorCode(
      myOrganizationHandler.addMember({ context, input }),
      "NOT_FOUND"
    )
    noWrites()
  })

  test("someone already in is CONFLICT", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin, otherMember)
    fakeDb.queue("query.user.findFirst", pablo)

    await expectErrorCode(
      myOrganizationHandler.addMember({ context, input }),
      "CONFLICT"
    )
    noWrites()
  })

  test("adds the user at once, with the role", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin, undefined)
    fakeDb.queue("query.user.findFirst", pablo)
    fakeDb.queue("insert", [memberRow({ id: "member-pablo", userId: "pablo" })])

    const added = await myOrganizationHandler.addMember({ context, input })

    expect(firstArg("insert", "values")).toMatchObject({
      organizationId: ORG_ID,
      userId: "pablo",
      role: "member",
    })
    expect([added.name, added.role, added.isCaller]).toEqual([
      "Pablo",
      "member",
      false,
    ])
  })

  test("a global admin who is only a member adds an owner", async () => {
    fakeDb.queue(
      "query.member.findFirst",
      { ...ownMember, userId: "admin-id" },
      undefined
    )
    fakeDb.queue("query.user.findFirst", pablo)
    fakeDb.queue("insert", [memberRow({ userId: "pablo", role: "owner" })])

    const added = await myOrganizationHandler.addMember({
      context: adminContext(),
      input: { ...input, role: "owner" },
    })

    expect(added.role).toBe("owner")
  })
})

describe("myOrganization.listCandidates", () => {
  const input = myOrganizationInput.listCandidates.parse({
    organizationId: ORG_ID,
    limit: 1,
  })
  const row = (id: string, name: string) => ({
    user: userRow({ id, name, email: `${id}@example.com` }),
    sortValue: name,
  })

  test("a member can't list who could be added", async () => {
    fakeDb.queue("query.member.findFirst", ownMember)

    await expectErrorCode(
      myOrganizationHandler.listCandidates({ context, input }),
      "FORBIDDEN"
    )
    expect(fakeDb.calls("select")).toEqual([])
  })

  test("answers a page by name with what identifies each user", async () => {
    fakeDb.queue("query.member.findFirst", ownAdmin)
    fakeDb.queue("select", [row("ana", "Ana"), row("luis", "Luis")])

    const answer = await myOrganizationHandler.listCandidates({
      context,
      input,
    })

    expect(answer.users).toEqual([
      { id: "ana", name: "Ana", email: "ana@example.com", image: null },
    ])
    expect(answer.nextCursor).not.toBeNull()
  })

  test("the last page has no cursor", async () => {
    fakeDb.queue("query.member.findFirst", ownOwner)
    fakeDb.queue("select", [row("ana", "Ana")])

    const answer = await myOrganizationHandler.listCandidates({
      context,
      input,
    })

    expect(answer.nextCursor).toBeNull()
  })

  test("a search of one character is refused", () => {
    expect(
      myOrganizationInput.listCandidates.safeParse({
        organizationId: ORG_ID,
        search: "a",
      }).success
    ).toBe(false)
  })
})

describe("myOrganization.updateMemberRole", () => {
  const withUser = <Row extends object>(row: Row) => ({
    ...row,
    user: userRow({ name: "Ana" }),
  })

  test("an admin can't demote an owner or make someone owner", async () => {
    fakeDb.queue("query.member.findFirst", withUser(otherOwner), ownAdmin)
    await expectErrorCode(
      myOrganizationHandler.updateMemberRole({
        context,
        input: { memberId: "member-ana", role: "member" },
      }),
      "FORBIDDEN"
    )
    fakeDb.queue("query.member.findFirst", withUser(otherMember), ownAdmin)
    await expectErrorCode(
      myOrganizationHandler.updateMemberRole({
        context,
        input: { memberId: "member-luis", role: "owner" },
      }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("demoting the last owner is CONFLICT", async () => {
    fakeDb.queue("query.member.findFirst", withUser(ownOwner), ownOwner)
    fakeDb.queue("query.member.findMany", [ownOwner, otherMember])

    await expectErrorCode(
      myOrganizationHandler.updateMemberRole({
        context,
        input: { memberId: "member-own", role: "admin" },
      }),
      "CONFLICT"
    )
    noWrites()
  })

  test("an admin promotes a member to admin", async () => {
    fakeDb.queue("query.member.findFirst", withUser(otherMember), ownAdmin)
    fakeDb.queue("update", undefined)

    const answer = await myOrganizationHandler.updateMemberRole({
      context,
      input: { memberId: "member-luis", role: "admin" },
    })

    expect(firstArg("update", "set")).toEqual({ role: "admin" })
    expect(answer).toMatchObject({ id: "member-luis", role: "admin" })
  })
})

describe("myOrganization.removeMember", () => {
  test("an admin can't remove an owner", async () => {
    fakeDb.queue("query.member.findFirst", otherOwner, ownAdmin)

    await expectErrorCode(
      myOrganizationHandler.removeMember({
        context,
        input: { memberId: "member-ana" },
      }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("a member can't remove anyone", async () => {
    fakeDb.queue("query.member.findFirst", otherMember, ownMember)

    await expectErrorCode(
      myOrganizationHandler.removeMember({
        context,
        input: { memberId: "member-luis" },
      }),
      "FORBIDDEN"
    )
    noWrites()
  })

  test("an admin removes a member and their repository, secret, hosted MCP server, SSH credential, SSH group and API shares with the organization", async () => {
    fakeDb.queue("query.member.findFirst", otherMember, ownAdmin)
    fakeDb.queue(
      "delete",
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    )

    await myOrganizationHandler.removeMember({
      context,
      input: { memberId: "member-luis" },
    })

    expect(fakeDb.calls("transaction")).toHaveLength(1)
    expect(fakeDb.calls("delete")).toHaveLength(7)
  })
})
