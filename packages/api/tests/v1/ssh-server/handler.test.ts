import { beforeEach, describe, expect, test } from "bun:test"
import {
  organizationRow,
  type SshCredentialRow,
  sshCredentialRow,
  sshServerRow,
  sshUsageRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import { SshFailure } from "#lib/ssh/client"
import { encryptCredentialSecret } from "#shared/ssh/credential-secret"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import { createFakeSshClient, HOST_FINGERPRINT } from "#tests/fixtures/ssh"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import { sshServerHandler } from "#v1/ssh-server/handler"
import { sshServerInput } from "#v1/ssh-server/input"
import { sshServerRouter } from "#v1/ssh-server/router"

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const USER_ID = "user-id"
const SERVER_ID = "00000000-0000-4000-8000-0000000000d1"
const CREDENTIAL_ID = "00000000-0000-4000-8000-0000000000c1"
const ANA_CREDENTIAL_ID = "00000000-0000-4000-8000-0000000000c2"

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})
const equipoRef = { id: equipo.id, name: equipo.name, slug: equipo.slug }

function credential(
  overrides: Partial<SshCredentialRow> = {}
): SshCredentialRow {
  const row = sshCredentialRow(overrides)
  return {
    ...row,
    ciphertext: encryptCredentialSecret(
      { kind: "password", password: "s3cr3t" },
      row
    ),
  }
}

// The rows below are encrypted once, under the key every test sets again.
testEnv.SECRETS_ENCRYPTION_KEY = KEY
const own = credential()
const anas = credential({
  id: ANA_CREDENTIAL_ID,
  userId: "ana-id",
  name: "root-key",
  username: "root",
})

/** Queues what `credentialsAvailableTo` reads: own rows, then shared ones. */
function queueAvailable(
  ownRows: SshCredentialRow[],
  shared: SshCredentialRow[] = []
) {
  fakeDb.queue(
    "select",
    ownRows,
    shared.map((each) => ({
      credential: each,
      organization: equipoRef,
      ownerName: "Ana",
    }))
  )
}

const serverTarget: LiveTarget = {
  kind: "ssh_server",
  id: SERVER_ID,
  ownerId: USER_ID,
}

beforeEach(() => {
  fakeDb.reset()
  resetLive()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("sshServer input", () => {
  test("a host with a port is refused, saying where the port goes", () => {
    const parsed = sshServerInput.scanHostKey.safeParse({
      host: "web-1.acme.lan:2222",
    })

    expect(parsed.success).toBe(false)
    expect(JSON.stringify(parsed.error?.issues)).toContain(
      "El puerto va en su propio campo"
    )
  })

  test("a host is stored lowercase, and IPv6 addresses are accepted", () => {
    expect(
      sshServerInput.scanHostKey.parse({ host: "Web-1.ACME.lan" }).host
    ).toBe("web-1.acme.lan")
    expect(sshServerInput.scanHostKey.parse({ host: "fd00::12" })).toEqual({
      host: "fd00::12",
      port: 22,
    })
  })

  test("a host with a user or a path is refused", () => {
    for (const host of ["root@web-1", "web-1/admin", "ssh://web-1"]) {
      expect(sshServerInput.scanHostKey.safeParse({ host }).success).toBe(false)
    }
  })
})

describe("sshServer.list", () => {
  test("without the encryption key, says so and reads nothing", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    expect(await sshServerHandler.list({ context })).toEqual({
      enabled: false,
      servers: [],
      shared: [],
    })
    expect(fakeDb.calls()).toEqual([])
  })

  test("shows each own server's credential and groups, and the shared ones with their address and username but no credential name", async () => {
    const withOwn = sshServerRow()
    const withShared = sshServerRow({
      id: "00000000-0000-4000-8000-0000000000d2",
      name: "db-1",
      credentialId: ANA_CREDENTIAL_ID,
    })
    const lost = sshServerRow({
      id: "00000000-0000-4000-8000-0000000000d3",
      name: "old-1",
      credentialId: "00000000-0000-4000-8000-0000000000c9",
    })
    const martas = sshServerRow({
      id: "00000000-0000-4000-8000-0000000000d4",
      userId: "marta-id",
      name: "cache-1",
      credentialId: "00000000-0000-4000-8000-0000000000c8",
    })
    fakeDb.queue("select", [withOwn, withShared, lost])
    queueAvailable([own], [anas])
    fakeDb.queue(
      "select",
      [{ serverId: withOwn.id, id: "group-1", name: "produccion" }],
      [
        {
          server: martas,
          group: { id: "group-9", name: "datos" },
          organization: equipoRef,
          ownerName: "Marta",
        },
      ]
    )
    queueAvailable([
      credential({
        id: "00000000-0000-4000-8000-0000000000c8",
        userId: "marta-id",
        username: "cache",
      }),
    ])

    const listed = await sshServerHandler.list({ context })

    expect(listed.servers.map((each) => [each.name, each.status])).toEqual([
      ["web-1", "usable"],
      ["db-1", "usable"],
      ["old-1", "credential-unavailable"],
    ])
    expect(listed.servers[0]?.credential).toEqual({
      id: CREDENTIAL_ID,
      name: "deploy",
      reference: "deploy",
      username: "deploy",
    })
    expect(listed.servers[0]?.groups).toEqual([
      { id: "group-1", name: "produccion" },
    ])
    expect(listed.servers[1]?.credential?.reference).toBe(
      "equipo-docs/root-key"
    )
    expect(listed.shared).toEqual([
      expect.objectContaining({
        name: "cache-1",
        address: "equipo-docs/datos/cache-1",
        username: "cache",
        status: "usable",
        ownerName: "Marta",
      }),
    ])
    expect(JSON.stringify(listed)).not.toContain("s3cr3t")
    expect(JSON.stringify(listed.shared)).not.toContain('"deploy"')
  })

  test("accepts an API key", async () => {
    fakeDb.queue("select", [])
    queueAvailable([])
    fakeDb.queue("select", [], [])

    const listed = await call(sshServerRouter.list, undefined, {
      context: apiKeyContext(),
    })

    expect(listed).toEqual({ enabled: true, servers: [], shared: [] })
  })
})

describe("sshServer.create", () => {
  const input = sshServerInput.create.parse({
    name: "web-1",
    host: "10.0.0.12",
    hostKey: { fingerprint: HOST_FINGERPRINT, algorithm: "ssh-ed25519" },
    credentialId: CREDENTIAL_ID,
  })

  test("only from a browser session", async () => {
    await expectErrorCode(
      call(sshServerRouter.create, input, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("stores the server with port 22, its host key and its credential", async () => {
    fakeDb.queue("select", [])
    queueAvailable([own])
    fakeDb.queue("insert", [sshServerRow()])

    const created = await sshServerHandler.create({ context, input })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual({
      userId: USER_ID,
      name: "web-1",
      description: null,
      host: "10.0.0.12",
      port: 22,
      hostKeyFingerprint: HOST_FINGERPRINT,
      hostKeyAlgorithm: "ssh-ed25519",
      credentialId: CREDENTIAL_ID,
    })
    expect(created.status).toBe("usable")
    expect(liveCalls.published).toEqual([
      { targets: [serverTarget], topics: ["ssh"] },
    ])
  })

  test("a credential shared with the owner is accepted", async () => {
    fakeDb.queue("select", [])
    queueAvailable([], [anas])
    fakeDb.queue("insert", [sshServerRow({ credentialId: ANA_CREDENTIAL_ID })])

    const created = await sshServerHandler.create({
      context,
      input: { ...input, credentialId: ANA_CREDENTIAL_ID },
    })

    expect(created.credential?.reference).toBe("equipo-docs/root-key")
  })

  test("another user's credential, not shared with the caller, is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("select", [])
    queueAvailable([own])

    await expectErrorCode(
      sshServerHandler.create({
        context,
        input: { ...input, credentialId: ANA_CREDENTIAL_ID },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("a taken name is CONFLICT", async () => {
    fakeDb.queue("select", [{ id: "other" }])

    await expectErrorCode(
      sshServerHandler.create({ context, input }),
      "CONFLICT"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("sshServer.update", () => {
  test("another user's server is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.sshServer.findFirst", undefined)

    await expectErrorCode(
      sshServerHandler.update({
        context,
        input: { id: SERVER_ID, description: "otra" },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a new host without the host key is BAD_REQUEST and nothing is written", async () => {
    fakeDb.queue("query.sshServer.findFirst", sshServerRow())

    await expectErrorCode(
      sshServerHandler.update({
        context,
        input: { id: SERVER_ID, host: "10.0.0.13" },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("the same host without a key is fine, and only what is sent changes", async () => {
    fakeDb.queue("query.sshServer.findFirst", sshServerRow())
    queueAvailable([own])
    fakeDb.queue("update", [sshServerRow({ description: "web" })])
    fakeDb.queue("select", [])

    await sshServerHandler.update({
      context,
      input: { id: SERVER_ID, host: "10.0.0.12", description: "web" },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({
      host: "10.0.0.12",
      description: "web",
    })
    expect(liveCalls.published).toEqual([
      { targets: [serverTarget], topics: ["ssh"] },
    ])
  })
})

describe("sshServer.delete", () => {
  test("another user's server is NOT_FOUND", async () => {
    fakeDb.queue("delete", [])

    await expectErrorCode(
      sshServerHandler.delete({ context, input: { id: SERVER_ID } }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })

  test("deletes the caller's server, telling who saw it before", async () => {
    setLiveAudience([USER_ID, "luis-id"])
    fakeDb.queue("delete", [{ id: SERVER_ID }])

    expect(
      await sshServerHandler.delete({ context, input: { id: SERVER_ID } })
    ).toEqual({ id: SERVER_ID, success: true })
    expect(liveCalls.audience).toEqual([[serverTarget]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "luis-id"], topics: ["ssh"] },
    ])
  })
})

describe("sshServer.scanHostKey", () => {
  test("returns the key the server presented, writing nothing", async () => {
    const client = createFakeSshClient()

    expect(
      await sshServerHandler.scanHostKey({
        context,
        input: { host: "10.0.0.12", port: 22 },
        client,
      })
    ).toEqual({ algorithm: "ssh-ed25519", fingerprint: HOST_FINGERPRINT })
    expect(client.scans).toEqual([{ host: "10.0.0.12", port: 22 }])
    expect(fakeDb.calls()).toEqual([])
  })

  test("an unreachable server is BAD_GATEWAY", async () => {
    const client = createFakeSshClient()
    client.nextScan = new SshFailure("unreachable", "No responde")

    await expectErrorCode(
      sshServerHandler.scanHostKey({
        context,
        input: { host: "10.0.0.12", port: 22 },
        client,
      }),
      "BAD_GATEWAY"
    )
  })

  test("only from a browser session", async () => {
    await expectErrorCode(
      call(
        sshServerRouter.scanHostKey,
        { host: "10.0.0.12" },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
  })
})

describe("sshServer.usage", () => {
  test("pages the entries newest first, naming who made each call", async () => {
    const rows = [
      {
        usage: sshUsageRow({ id: "u-1", userId: "marta-id" }),
        caller: { id: "marta-id", name: "Marta" },
      },
      { usage: sshUsageRow({ id: "u-2" }), caller: null },
      { usage: sshUsageRow({ id: "u-3" }), caller: null },
    ]
    fakeDb.queue("select", rows)

    const page = await sshServerHandler.usage({
      context,
      input: { limit: 2 },
    })

    expect(page.entries.map((entry) => entry.id)).toEqual(["u-1", "u-2"])
    expect(page.entries[0]?.user).toEqual({ id: "marta-id", name: "Marta" })
    expect(page.entries[0]?.command).toBe("uptime")
    expect(page.nextCursor).not.toBeNull()
  })
})

describe("sshServer.purgeUsage", () => {
  test("deletes the old entries and counts them", async () => {
    fakeDb.queue("delete", [{ id: "a" }])

    expect(await sshServerHandler.purgeUsage()).toBe(1)
  })
})
