import { beforeEach, describe, expect, test } from "bun:test"
import { fakeDb } from "#tests/fixtures/db"
import {
  relatedResources,
  resolveNoticeResource,
  resourceAudience,
} from "#v1/notice/resource"

const ana = { id: "user-ana", name: "Ana", email: "ana@acme.test" }
const luis = { id: "user-luis", name: "Luis", email: "luis@acme.test" }
const pepe = { id: "user-pepe", name: "Pepe", email: "pepe@casa.test" }

beforeEach(() => fakeDb.reset())

describe("resolveNoticeResource", () => {
  test("an own group by name", async () => {
    fakeDb.queue("query.sshServerGroup.findFirst", {
      id: "group-1",
      name: "infra",
      userId: "user-ana",
    })

    expect(
      await resolveNoticeResource("user-ana", {
        kind: "ssh_group",
        name: "infra",
      })
    ).toEqual({
      kind: "ssh_group",
      id: "group-1",
      name: "infra",
      ownerId: "user-ana",
    })
  })

  test("a shared group by `<organization>/<group>`", async () => {
    fakeDb.queue("select", [
      { id: "group-1", name: "infra", ownerId: "user-luis" },
    ])

    expect(
      await resolveNoticeResource("user-ana", {
        kind: "ssh_group",
        name: "acme/infra",
      })
    ).toEqual({
      kind: "ssh_group",
      id: "group-1",
      name: "infra",
      ownerId: "user-luis",
    })
    expect(fakeDb.calls("query.sshServerGroup.findFirst")).toEqual([])
  })

  test("a group the user can't use is null", async () => {
    fakeDb.queue("select", [])

    expect(
      await resolveNoticeResource("user-ana", {
        kind: "ssh_group",
        name: "acme/otro",
      })
    ).toBeNull()
  })
})

describe("resourceAudience", () => {
  test("the owner and the sharing organizations' members, once each, by name", async () => {
    fakeDb.queue("select", [pepe, ana, luis, ana], [luis])

    const audience = await resourceAudience({
      kind: "api",
      id: "api-1",
      name: "grafana",
      ownerId: "user-luis",
    })

    expect(audience.map((each) => each.name)).toEqual(["Ana", "Luis", "Pepe"])
  })

  test("a platform repository's audience is the admins", async () => {
    fakeDb.queue("select", [ana])

    const audience = await resourceAudience({
      kind: "repository",
      id: "repo-1",
      name: "docs",
      ownerId: null,
    })

    expect(audience).toEqual([ana])
    expect(fakeDb.calls("select")).toHaveLength(1)
  })
})

describe("relatedResources", () => {
  test("a server also counts the groups holding it", async () => {
    fakeDb.queue("select", [{ id: "group-1" }])

    expect(
      await relatedResources({
        kind: "ssh_server",
        id: "server-1",
        name: "web-1",
        ownerId: "user-ana",
      })
    ).toEqual([
      { kind: "ssh_server", id: "server-1" },
      { kind: "ssh_group", id: "group-1" },
    ])
  })

  test("any other resource is only itself, without reading", async () => {
    expect(
      await relatedResources({
        kind: "api",
        id: "api-1",
        name: "grafana",
        ownerId: "user-ana",
      })
    ).toEqual([{ kind: "api", id: "api-1" }])
    expect(fakeDb.calls("select")).toEqual([])
  })
})
