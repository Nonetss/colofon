import { beforeEach, describe, expect, test } from "bun:test"
import {
  memberRow,
  organizationRow,
  sshServerGroupRow,
  sshServerRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { LiveChange, LiveTarget } from "#v1/live/notifier/notifier"
import { sshGroupHandler } from "#v1/ssh-group/handler"
import { createSshGroupExecutor } from "#v1/ssh-group/mcp/executor"
import { sshGroupRouter } from "#v1/ssh-group/router"

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const GROUP_ID = "00000000-0000-4000-8000-0000000000e1"
const WEB = sshServerRow()
const DB = sshServerRow({
  id: "00000000-0000-4000-8000-0000000000d2",
  name: "db-1",
})

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

/** A group as the store reads it, with its servers and shares. */
function loaded(
  servers = [WEB],
  organizations: (typeof equipo)[] = [],
  overrides = {}
) {
  return {
    ...sshServerGroupRow(overrides),
    members: servers.map((server) => ({ server })),
    shares: organizations.map((organization) => ({ organization })),
  }
}

const groupTarget: LiveTarget = {
  kind: "ssh_group",
  id: GROUP_ID,
  ownerId: "user-id",
}
const published: LiveChange = { targets: [groupTarget], topics: ["ssh"] }

beforeEach(() => {
  fakeDb.reset()
  resetLive()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("sshGroup.list", () => {
  test("without the encryption key, says so and reads nothing", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    expect(await sshGroupHandler.list({ context })).toEqual({
      enabled: false,
      groups: [],
    })
    expect(fakeDb.calls()).toEqual([])
  })

  test("lists each group with its servers by name and its organizations", async () => {
    fakeDb.queue("query.sshServerGroup.findMany", [loaded([WEB, DB], [equipo])])

    const { groups } = await call(sshGroupRouter.list, undefined, {
      context: apiKeyContext(),
    })

    expect(groups[0]).toMatchObject({
      name: "produccion",
      servers: [
        { id: DB.id, name: "db-1" },
        { id: WEB.id, name: "web-1" },
      ],
      organizations: [{ id: "org-equipo", slug: "equipo-docs" }],
    })
  })
})

describe("sshGroup.create", () => {
  test("only from a browser session", async () => {
    await expectErrorCode(
      call(
        sshGroupRouter.create,
        { name: "produccion", serverIds: [] },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("stores the group with exactly its servers, in one transaction", async () => {
    fakeDb.queue("select", [], [{ id: WEB.id }, { id: DB.id }])
    fakeDb.queue("insert", [sshServerGroupRow()], [])
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([WEB, DB]))

    const created = await sshGroupHandler.create({
      context,
      input: {
        name: "produccion",
        description: null,
        serverIds: [WEB.id, DB.id],
      },
    })

    expect(fakeDb.calls("transaction")).toHaveLength(1)
    const [, members] = fakeDb.calls("insert")
    if (!members) throw new Error("no members recorded")
    expect(stepArgs(members, "values")[0]).toEqual([
      { groupId: GROUP_ID, serverId: WEB.id },
      { groupId: GROUP_ID, serverId: DB.id },
    ])
    expect(created.servers.map((server) => server.name)).toEqual([
      "db-1",
      "web-1",
    ])
    expect(liveCalls.published).toEqual([published])
  })

  test("another user's server is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("select", [], [{ id: WEB.id }])

    await expectErrorCode(
      sshGroupHandler.create({
        context,
        input: {
          name: "produccion",
          description: null,
          serverIds: [WEB.id, "00000000-0000-4000-8000-0000000000d9"],
        },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("a taken name is CONFLICT", async () => {
    fakeDb.queue("select", [{ id: "other" }])

    await expectErrorCode(
      sshGroupHandler.create({
        context,
        input: { name: "produccion", description: null, serverIds: [] },
      }),
      "CONFLICT"
    )
  })
})

describe("sshGroup.update", () => {
  test("a server list replaces the group's servers", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([WEB]))
    fakeDb.queue("select", [{ id: DB.id }])
    fakeDb.queue("delete", [])
    fakeDb.queue("insert", [])
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([DB]))

    const updated = await sshGroupHandler.update({
      context,
      input: { id: GROUP_ID, serverIds: [DB.id] },
    })

    expect(fakeDb.calls("delete")).toHaveLength(1)
    expect(updated.servers.map((server) => server.name)).toEqual(["db-1"])
    expect(liveCalls.published).toEqual([published])
  })

  test("renaming a shared group onto a name shared with its organization is CONFLICT", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([WEB], [equipo]))
    fakeDb.queue("select", [], [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      sshGroupHandler.update({
        context,
        input: { id: GROUP_ID, name: "datos" },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("another user's group is NOT_FOUND", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", undefined)

    await expectErrorCode(
      sshGroupHandler.update({ context, input: { id: GROUP_ID, name: "x" } }),
      "NOT_FOUND"
    )
  })
})

describe("sshGroup.share", () => {
  test("only from a browser session", async () => {
    await expectErrorCode(
      call(
        sshGroupRouter.share,
        { id: GROUP_ID, organizationIds: [] },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
  })

  test("an organization the owner isn't in is NOT_FOUND", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", loaded())
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      sshGroupHandler.share({
        context,
        input: { id: GROUP_ID, organizationIds: ["ajena"] },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("a name another group already shares with the organization is CONFLICT", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", loaded())
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      sshGroupHandler.share({
        context,
        input: { id: GROUP_ID, organizationIds: ["org-equipo"] },
      }),
      "CONFLICT"
    )
  })

  test("replaces the shares in one transaction, telling who saw it before and who sees it after", async () => {
    setLiveAudience(["user-id", "marta-id"])
    fakeDb.queue("query.sshServerGroup.findFirst", loaded())
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [])
    fakeDb.queue("delete", [])
    fakeDb.queue("insert", [])

    const shared = await sshGroupHandler.share({
      context,
      input: { id: GROUP_ID, organizationIds: ["org-equipo"] },
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual([
      { groupId: GROUP_ID, organizationId: "org-equipo" },
    ])
    expect(shared.organizations.map((each) => each.slug)).toEqual([
      "equipo-docs",
    ])
    expect(liveCalls.audience).toEqual([[groupTarget]])
    expect(liveCalls.published).toEqual([
      { users: ["user-id", "marta-id"], ...published },
    ])
  })
})

describe("sshGroup.delete", () => {
  test("deletes the caller's group, telling who saw it before", async () => {
    setLiveAudience(["marta-id"])
    fakeDb.queue("delete", [{ id: GROUP_ID }])

    expect(
      await sshGroupHandler.delete({ context, input: { id: GROUP_ID } })
    ).toEqual({ id: GROUP_ID, success: true })
    expect(liveCalls.audience).toEqual([[groupTarget]])
    expect(liveCalls.published).toEqual([
      { users: ["user-id", "marta-id"], topics: ["ssh"] },
    ])
  })

  test("another user's group is NOT_FOUND and nothing is published", async () => {
    fakeDb.queue("delete", [])

    await expectErrorCode(
      sshGroupHandler.delete({ context, input: { id: GROUP_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("the MCP's group writes", () => {
  const executor = () => createSshGroupExecutor("user-id")

  test("ssh_save_group creates a group with the caller's servers by name", async () => {
    fakeDb.queue("select", [
      { id: WEB.id, name: "web-1" },
      { id: DB.id, name: "db-1" },
    ])
    fakeDb.queue("query.sshServerGroup.findFirst", undefined)
    fakeDb.queue("insert", [sshServerGroupRow()], [])
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([WEB, DB]))

    const outcome = await executor().saveGroup({
      name: "produccion",
      servers: ["web-1", "db-1"],
    })

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.value.created).toBe(true)
    const [, members] = fakeDb.calls("insert")
    if (!members) throw new Error("no members recorded")
    expect(stepArgs(members, "values")[0]).toEqual([
      { groupId: GROUP_ID, serverId: WEB.id },
      { groupId: GROUP_ID, serverId: DB.id },
    ])
    expect(liveCalls.published).toEqual([published])
  })

  test("a server that isn't the caller's is refused, naming it, and nothing is stored", async () => {
    fakeDb.queue("select", [{ id: WEB.id, name: "web-1" }])

    const outcome = await executor().saveGroup({
      name: "produccion",
      servers: ["web-1", "equipo-docs/datos/db-1"],
    })

    expect(outcome).toEqual({
      ok: false,
      message: expect.stringContaining("equipo-docs/datos/db-1"),
    })
    expect(fakeDb.calls("insert")).toEqual([])
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("an update without servers keeps them", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", sshServerGroupRow())
    fakeDb.queue("update", [])
    fakeDb.queue("query.sshServerGroup.findFirst", loaded([WEB]))

    const outcome = await executor().saveGroup({
      name: "produccion",
      description: "web",
    })

    expect(outcome.ok).toBe(true)
    expect(fakeDb.calls("delete")).toEqual([])
    expect(liveCalls.published).toEqual([published])
  })

  test("ssh_delete_group refuses an unknown name", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", undefined)

    expect((await executor().deleteGroup("nada")).ok).toBe(false)
    expect(fakeDb.calls("delete")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})
