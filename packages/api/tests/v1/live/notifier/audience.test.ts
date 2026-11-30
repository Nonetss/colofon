import { beforeEach, describe, expect, test } from "bun:test"
import { fakeDb } from "#tests/fixtures/db"
import { liveAudience } from "#v1/live/notifier/audience"

beforeEach(() => {
  fakeDb.reset()
})

describe("liveAudience", () => {
  test("is the owner and the members of the organizations it is shared with", async () => {
    fakeDb.queue("select", [
      { organizationId: "acme" },
      { organizationId: "casa" },
    ])
    fakeDb.queue("select", [
      { userId: "luis" },
      { userId: "ana" },
      { userId: "marta" },
    ])

    expect(
      await liveAudience([{ kind: "api", id: "a1", ownerId: "ana" }])
    ).toEqual(["ana", "luis", "marta"])
    expect(fakeDb.calls("select")).toHaveLength(2)
  })

  test("an unshared resource is its owner alone, with no member query", async () => {
    fakeDb.queue("select", [])

    expect(
      await liveAudience([{ kind: "secret", id: "s1", ownerId: "ana" }])
    ).toEqual(["ana"])
    expect(fakeDb.calls("select")).toHaveLength(1)
  })

  test("an organization is its members, read once for several targets", async () => {
    fakeDb.queue("select", [{ organizationId: "acme" }])
    fakeDb.queue("select", [{ userId: "luis" }, { userId: "pepe" }])

    expect(
      await liveAudience([
        { kind: "organization", id: "acme" },
        { kind: "ssh_server", id: "srv", ownerId: "ana" },
      ])
    ).toEqual(["ana", "luis", "pepe"])
    expect(fakeDb.calls("select")).toHaveLength(2)
  })
})
