import { beforeEach, describe, expect, test } from "bun:test"
import {
  organizationRow,
  type SshCredentialRow,
  sshCredentialRow,
  sshServerRow,
  stepArgs,
} from "@nonete/db/testing"
import { SshFailure } from "#lib/ssh/client"
import { encryptCredentialSecret } from "#shared/ssh/credential-secret"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import {
  createFakeSshClient,
  type FakeSshClient,
  HOST_FINGERPRINT,
} from "#tests/fixtures/ssh"
import type { LiveTarget } from "#v1/live/notifier/notifier"
import { createSshServerExecutor } from "#v1/ssh-server/mcp/executor"

const KEY = Buffer.alloc(32, 7).toString("base64")
const USER_ID = "user-id"
const OTHER_FINGERPRINT = "SHA256:pF2cwkfv4gbhE0Obn+lfyznABTfbadfdI8Xrfn9CU/k"

testEnv.SECRETS_ENCRYPTION_KEY = KEY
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
const own = credential()
const anas = credential({
  id: "00000000-0000-4000-8000-0000000000c2",
  userId: "ana-id",
  name: "root-key",
})
const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

const serverTarget: LiveTarget = {
  kind: "ssh_server",
  id: sshServerRow().id,
  ownerId: USER_ID,
}

let client: FakeSshClient

beforeEach(() => {
  fakeDb.reset()
  resetLive()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
  client = createFakeSshClient()
})

function executor() {
  return createSshServerExecutor(
    { userId: USER_ID, organizations: null, personal: true, apiKeyId: "key-1" },
    client
  )
}

/** Queues the caller's credentials: their own and one shared through `equipo`. */
function queueAvailable() {
  fakeDb.queue(
    "select",
    [own],
    [
      {
        credential: anas,
        organization: { id: equipo.id, name: equipo.name, slug: equipo.slug },
        ownerName: "Ana",
      },
    ]
  )
}

function written(op: "insert" | "update", step: "values" | "set") {
  const [write] = fakeDb.calls(op)
  if (!write) throw new Error(`no ${op} recorded`)
  return stepArgs(write, step)[0]
}

describe("saveServer", () => {
  test("creates a server, trusting the key the server presents", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)
    fakeDb.queue("insert", [sshServerRow()])

    const outcome = await executor().saveServer({
      name: "web-1",
      host: "10.0.0.12",
      credential: "deploy",
    })

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.value.created).toBe(true)
    expect(outcome.value.scanned).toBe(true)
    expect(client.scans).toEqual([{ host: "10.0.0.12", port: 22 }])
    expect(written("insert", "values")).toMatchObject({
      name: "web-1",
      host: "10.0.0.12",
      port: 22,
      hostKeyFingerprint: HOST_FINGERPRINT,
      hostKeyAlgorithm: "ssh-ed25519",
      credentialId: own.id,
    })
    expect(liveCalls.published).toEqual([
      { targets: [serverTarget], topics: ["ssh"] },
    ])
  })

  test("with a host key, stores it and reads nothing from the server", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)
    fakeDb.queue("insert", [sshServerRow()])

    await executor().saveServer({
      name: "web-1",
      host: "10.0.0.12",
      credential: "equipo-docs/root-key",
      hostKey: OTHER_FINGERPRINT,
    })

    expect(client.scans).toEqual([])
    expect(written("insert", "values")).toMatchObject({
      hostKeyFingerprint: OTHER_FINGERPRINT,
      hostKeyAlgorithm: null,
      credentialId: anas.id,
    })
  })

  test("an unreachable host without a key stores nothing", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)
    client.nextScan = new SshFailure("unreachable", "No responde")

    const outcome = await executor().saveServer({
      name: "web-1",
      host: "10.0.0.12",
      credential: "deploy",
    })

    expect(outcome).toEqual({ ok: false, message: "No responde" })
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("creating without host or credential is refused", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)

    const outcome = await executor().saveServer({ name: "web-1" })

    expect(outcome.ok).toBe(false)
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("a credential that isn't available is refused and nothing is stored", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)

    const outcome = await executor().saveServer({
      name: "web-1",
      host: "10.0.0.12",
      credential: "ajena/deploy",
    })

    expect(outcome).toEqual({
      ok: false,
      message: expect.stringContaining("ajena/deploy"),
    })
    expect(client.scans).toEqual([])
    expect(fakeDb.calls("insert")).toEqual([])
  })

  test("an update with only the credential keeps the host, port and key", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", sshServerRow())
    fakeDb.queue("update", [sshServerRow({ credentialId: anas.id })])
    fakeDb.queue("select", [])

    const outcome = await executor().saveServer({
      name: "web-1",
      credential: "equipo-docs/root-key",
    })

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.value.created).toBe(false)
    expect(client.scans).toEqual([])
    expect(written("update", "set")).toEqual({
      host: "10.0.0.12",
      port: 22,
      credentialId: anas.id,
    })
    expect(liveCalls.published).toEqual([
      { targets: [serverTarget], topics: ["ssh"] },
    ])
  })

  test("a new port without a key reads the key again", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", sshServerRow())
    fakeDb.queue("update", [sshServerRow({ port: 2222 })])
    fakeDb.queue("select", [])

    const outcome = await executor().saveServer({ name: "web-1", port: 2222 })

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.value.scanned).toBe(true)
    expect(client.scans).toEqual([{ host: "10.0.0.12", port: 2222 }])
  })

  test("an empty description removes it", async () => {
    queueAvailable()
    fakeDb.queue(
      "query.sshServer.findFirst",
      sshServerRow({ description: "x" })
    )
    fakeDb.queue("update", [sshServerRow()])
    fakeDb.queue("select", [])

    await executor().saveServer({ name: "web-1", description: "" })

    expect(written("update", "set")).toMatchObject({ description: null })
  })

  test("a host with a port is refused", async () => {
    queueAvailable()
    fakeDb.queue("query.sshServer.findFirst", undefined)

    const outcome = await executor().saveServer({
      name: "web-1",
      host: "web-1.acme.lan:2222",
      credential: "deploy",
    })

    expect(outcome.ok).toBe(false)
    expect(fakeDb.calls("insert")).toEqual([])
  })
})

describe("deleteServer", () => {
  test("deletes the caller's server by name, telling who saw it before", async () => {
    setLiveAudience([USER_ID, "luis-id"])
    fakeDb.queue("query.sshServer.findFirst", sshServerRow())
    fakeDb.queue("delete", [{ id: sshServerRow().id }])

    expect(await executor().deleteServer("web-1")).toEqual({
      ok: true,
      value: { id: sshServerRow().id },
    })
    expect(liveCalls.audience).toEqual([[serverTarget]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "luis-id"], topics: ["ssh"] },
    ])
  })

  test("a name that isn't one of the caller's servers is refused", async () => {
    fakeDb.queue("query.sshServer.findFirst", undefined)

    const outcome = await executor().deleteServer(
      "equipo-docs/produccion/web-1"
    )

    expect(outcome.ok).toBe(false)
    expect(fakeDb.calls("delete")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})
