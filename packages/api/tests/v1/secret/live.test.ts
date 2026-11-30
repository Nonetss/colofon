import { beforeEach, describe, expect, test } from "bun:test"
import { memberRow, organizationRow, secretRow } from "@nonete/db/testing"
import { encryptValues } from "#lib/crypto/cipher"
import { userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import { secretHandler } from "#v1/secret/handler"
import { secretInput } from "#v1/secret/input"

// What the secret writes push to the open pages of everyone who sees them.

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const USER_ID = "user-id"
const SECRET_ID = "00000000-0000-4000-8000-000000000001"
const target: LiveTarget = { kind: "secret", id: SECRET_ID, ownerId: USER_ID }

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

function stored() {
  return {
    ...secretRow({
      fieldNames: ["token"],
      ciphertext: encryptValues(
        { token: "stored-token" },
        { secretId: SECRET_ID, userId: USER_ID }
      ),
    }),
    shares: [{ organization: equipo }],
  }
}

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  resetLive()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("secret writes: live changes", () => {
  test("a create publishes secrets to whoever sees the new secret", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [secretRow()])

    await secretHandler.create({
      context,
      input: secretInput.create.parse({
        name: "npm",
        fields: [{ name: "token", value: "tok-1234" }],
        origins: ["https://registry.npmjs.org"],
      }),
    })

    expect(liveCalls.published).toEqual([
      { targets: [target], topics: ["secrets"] },
    ])
  })

  test("a refused create publishes nothing", async () => {
    fakeDb.queue("select", [{ id: SECRET_ID }])

    await expectErrorCode(
      secretHandler.create({
        context,
        input: secretInput.create.parse({
          name: "npm",
          fields: [{ name: "token", value: "tok-1234" }],
          origins: ["https://registry.npmjs.org"],
        }),
      }),
      "CONFLICT"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("an update publishes secrets to whoever sees it", async () => {
    fakeDb.queue("query.secret.findFirst", stored())
    fakeDb.queue("update", [secretRow()])

    await secretHandler.update({
      context,
      input: { id: SECRET_ID, description: "npm" },
    })

    expect(liveCalls.published).toEqual([
      { targets: [target], topics: ["secrets"] },
    ])
  })

  test("an update of another user's secret publishes nothing", async () => {
    fakeDb.queue("query.secret.findFirst", undefined)

    await expectErrorCode(
      secretHandler.update({ context, input: { id: SECRET_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("a delete publishes secrets to the owner and whoever saw it before", async () => {
    setLiveAudience(["luis", "marta"])
    fakeDb.queue("delete", [{ id: SECRET_ID }])

    await secretHandler.delete({ context, input: { id: SECRET_ID } })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "luis", "marta"], topics: ["secrets"] },
    ])
  })

  test("a delete of another user's secret publishes nothing", async () => {
    fakeDb.queue("delete", [])

    await expectErrorCode(
      secretHandler.delete({ context, input: { id: SECRET_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("a share publishes secrets to whoever saw it before and sees it after", async () => {
    setLiveAudience(["luis"])
    fakeDb.queue("query.secret.findFirst", stored())
    fakeDb.queue("delete", [])

    await secretHandler.share({
      context,
      input: { id: SECRET_ID, organizationIds: [] },
    })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: ["luis"], targets: [target], topics: ["secrets"] },
    ])
  })

  test("a refused share reads no audience and publishes nothing", async () => {
    fakeDb.queue("query.secret.findFirst", stored())
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: equipo.id }), organization: equipo },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      secretHandler.share({
        context,
        input: { id: SECRET_ID, organizationIds: [equipo.id] },
      }),
      "CONFLICT"
    )
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})
