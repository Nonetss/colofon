import { beforeEach, describe, expect, test } from "bun:test"
import {
  organizationRow,
  type SshCredentialRow,
  sshCredentialRow,
  sshServerRow,
  stepArgs,
} from "@nonete/db/testing"
import { z } from "zod"
import { SshFailure } from "#lib/ssh/client"
import { encryptCredentialSecret } from "#shared/ssh/credential-secret"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  createFakeSshClient,
  type FakeSshClient,
  ranResult,
} from "#tests/fixtures/ssh"
import { runSshCommand } from "#v1/ssh-server/mcp/command"

const KEY = Buffer.alloc(32, 7).toString("base64")
const caller = {
  userId: "user-id",
  organizations: null,
  personal: true,
  apiKeyId: "key-1",
}
const PASSWORD = "s3cr3t-guardado"

testEnv.SECRETS_ENCRYPTION_KEY = KEY
function credential(
  overrides: Partial<SshCredentialRow> = {}
): SshCredentialRow {
  const row = sshCredentialRow(overrides)
  return {
    ...row,
    ciphertext: encryptCredentialSecret(
      { kind: "password", password: PASSWORD },
      row
    ),
  }
}
const own = credential()

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

const usageRow = z.object({
  userId: z.string(),
  apiKeyId: z.string().nullable(),
  serverId: z.string().nullable(),
  serverOwnerId: z.string().nullable(),
  serverName: z.string(),
  command: z.string(),
  outcome: z.string(),
  exitCode: z.number().nullable(),
  detail: z.string().nullable(),
})

/** The usage entry the call recorded. */
function recorded() {
  const [insert] = fakeDb.calls("insert")
  if (!insert) throw new Error("no usage recorded")
  return usageRow.parse(stepArgs(insert, "values")[0])
}

let client: FakeSshClient

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
  client = createFakeSshClient()
})

/** Queues an own server named `web-1` and the caller's credentials. */
function queueOwnServer(server = sshServerRow(), credentials = [own]) {
  fakeDb.queue("query.sshServer.findFirst", server)
  fakeDb.queue("select", credentials, [])
}

describe("runSshCommand", () => {
  test("runs the command on the caller's server with its credential and records it", async () => {
    queueOwnServer()
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])
    client.nextRun = ranResult({ stdout: "up 3 days\n" })

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "uptime" },
      client
    )

    expect(outcome).toEqual({
      ok: true,
      result: ranResult({ stdout: "up 3 days\n" }),
    })
    expect(client.runs).toEqual([
      {
        target: {
          host: "10.0.0.12",
          port: 22,
          hostKeyFingerprint: sshServerRow().hostKeyFingerprint,
        },
        login: { kind: "password", password: PASSWORD, username: "deploy" },
        request: { command: "uptime", stdin: null, timeoutMs: 60_000 },
      },
    ])
    expect(recorded()).toMatchObject({
      userId: "user-id",
      apiKeyId: "key-1",
      serverName: "web-1",
      serverOwnerId: "user-id",
      command: "uptime",
      outcome: "ran",
      exitCode: 0,
    })
    expect(fakeDb.calls("update")).toHaveLength(1)
  })

  test("a non-zero exit is a result, not an error", async () => {
    queueOwnServer()
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])
    client.nextRun = ranResult({ exitCode: 2, stderr: "no such file\n" })

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "ls /no-existe" },
      client
    )

    expect(outcome.ok).toBe(true)
    expect(recorded().exitCode).toBe(2)
  })

  test("masks the password in the output and in the logged command", async () => {
    queueOwnServer()
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])
    client.nextRun = ranResult({
      stdout: `pass=${PASSWORD}\n`,
      stderr: Buffer.from(PASSWORD).toString("base64"),
    })

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: `echo ${PASSWORD}` },
      client
    )

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.result.stdout).toBe("pass=[secret]\n")
    expect(outcome.result.stderr).toBe("[secret]")
    expect(recorded().command).toBe("echo [secret]")
  })

  test("a timeout returns what it printed and is recorded as such", async () => {
    queueOwnServer()
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])
    client.nextRun = ranResult({
      exitCode: null,
      timedOut: true,
      stdout: "partial",
    })

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "sleep 120", timeoutSeconds: 5 },
      client
    )

    if (!outcome.ok) throw new Error(outcome.message)
    expect(outcome.result.stdout).toBe("partial")
    expect(client.runs[0]?.request.timeoutMs).toBe(5000)
    expect(recorded().outcome).toBe("timeout")
  })

  test("an unknown server is refused, recorded and never connected", async () => {
    fakeDb.queue("query.sshServer.findFirst", undefined)
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      caller,
      { server: "nada", command: "uptime" },
      client
    )

    expect(outcome.ok).toBe(false)
    expect(client.runs).toEqual([])
    expect(recorded()).toMatchObject({ outcome: "refused", serverId: null })
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a key without personal resources can't reach the caller's own server", async () => {
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      { ...caller, personal: false, organizations: ["org-a"] },
      { server: "web-1", command: "uptime" },
      client
    )

    expect(outcome.ok).toBe(false)
    expect(client.runs).toEqual([])
    expect(fakeDb.calls("query.sshServer.findFirst")).toEqual([])
  })

  test("a key that reaches no organization finds no shared server, without a query", async () => {
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      { ...caller, organizations: [] },
      { server: "acme/web/web-1", command: "uptime" },
      client
    )

    expect(outcome.ok).toBe(false)
    expect(fakeDb.calls("select")).toEqual([])
  })

  test("a server whose credential is no longer shared with its owner is refused without connecting", async () => {
    queueOwnServer(sshServerRow({ credentialId: "gone" }))
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "uptime" },
      client
    )

    expect(outcome).toEqual({
      ok: false,
      message: expect.stringContaining("no longer shared"),
    })
    expect(client.runs).toEqual([])
    expect(recorded().outcome).toBe("refused")
  })

  test("an unreadable credential is refused without connecting", async () => {
    queueOwnServer(sshServerRow(), [{ ...own, ciphertext: "roto" }])
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "uptime" },
      client
    )

    expect(outcome.ok).toBe(false)
    expect(client.runs).toEqual([])
  })

  test("a refused login or a changed host key is a failure, recorded without the password", async () => {
    queueOwnServer()
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])
    client.nextRun = new SshFailure("host-key", "La clave no coincide")

    const outcome = await runSshCommand(
      caller,
      { server: "web-1", command: "uptime" },
      client
    )

    expect(outcome).toEqual({ ok: false, message: "La clave no coincide" })
    expect(recorded()).toMatchObject({
      outcome: "failed",
      detail: "La clave no coincide",
    })
  })

  test("a member runs a command on a server of a group shared with them, with the owner's credential", async () => {
    const luis = sshServerRow({ userId: "luis-id" })
    const anas = credential({ id: "cred-ana", userId: "ana-id" })
    fakeDb.queue(
      "select",
      [
        {
          server: { ...luis, credentialId: "cred-ana" },
          group: { id: "group-1", name: "produccion" },
          organization: { id: equipo.id, name: equipo.name, slug: equipo.slug },
          ownerName: "Luis",
        },
      ],
      [],
      [
        {
          credential: anas,
          organization: {
            id: equipo.id,
            name: equipo.name,
            slug: equipo.slug,
          },
          ownerName: "Ana",
        },
      ]
    )
    fakeDb.queue("insert", [])
    fakeDb.queue("update", [])

    const outcome = await runSshCommand(
      {
        userId: "marta-id",
        organizations: null,
        personal: true,
        apiKeyId: null,
      },
      { server: "equipo-docs/produccion/web-1", command: "df -h" },
      client
    )

    expect(outcome.ok).toBe(true)
    expect(client.runs[0]?.login.username).toBe("deploy")
    expect(recorded()).toMatchObject({
      userId: "marta-id",
      serverOwnerId: "luis-id",
      serverName: "equipo-docs/produccion/web-1",
    })
  })

  test("someone outside the group's organizations can't reach its servers", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [])

    const outcome = await runSshCommand(
      {
        userId: "pablo-id",
        organizations: null,
        personal: true,
        apiKeyId: null,
      },
      { server: "equipo-docs/produccion/web-1", command: "uptime" },
      client
    )

    expect(outcome.ok).toBe(false)
    expect(client.runs).toEqual([])
  })
})
