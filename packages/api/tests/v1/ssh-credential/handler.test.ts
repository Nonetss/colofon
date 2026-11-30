import { beforeEach, describe, expect, test } from "bun:test"
import {
  type FakeDbCall,
  memberRow,
  organizationRow,
  type SshCredentialRow,
  sshCredentialRow,
  stepArgs,
  userRow,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import { z } from "zod"
import {
  type CredentialSecret,
  decryptCredentialSecret,
  encryptCredentialSecret,
} from "#shared/ssh/credential-secret"
import { apiKeyContext, userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import { ENCRYPTED_KEY, KEY_PASSPHRASE, PLAIN_KEY } from "#tests/fixtures/ssh"
import type { LiveChange, LiveTarget } from "#v1/live/notifier/notifier"
import { sshCredentialHandler } from "#v1/ssh-credential/handler"
import { sshCredentialRouter } from "#v1/ssh-credential/router"

const KEY = Buffer.alloc(32, 7).toString("base64")
const context = userContext()
const USER_ID = "user-id"
const CREDENTIAL_ID = "00000000-0000-4000-8000-0000000000c1"
const PASSWORD = "contraseña-guardada"

const equipo = organizationRow({
  id: "org-equipo",
  name: "Equipo docs",
  slug: "equipo-docs",
})

/** A credential of the caller's whose ciphertext holds `secret`. */
function storedRow(
  secret: CredentialSecret = { kind: "password", password: PASSWORD },
  overrides: Partial<SshCredentialRow> = {}
): SshCredentialRow {
  return sshCredentialRow({
    kind: secret.kind,
    ciphertext: encryptCredentialSecret(secret, {
      id: CREDENTIAL_ID,
      userId: USER_ID,
    }),
    ...overrides,
  })
}

function withShares(
  row: SshCredentialRow,
  organizations: (typeof equipo)[] = []
): SshCredentialRow & { shares: { organization: typeof equipo }[] } {
  return {
    ...row,
    shares: organizations.map((organization) => ({ organization })),
  }
}

const writtenCredential = z.object({
  id: z.string().optional(),
  kind: z.string().optional(),
  ciphertext: z.string().optional(),
  publicKeyFingerprint: z.string().nullable().optional(),
  hasPassphrase: z.boolean().optional(),
  username: z.string().optional(),
})

function written(call: FakeDbCall | undefined, step: "values" | "set") {
  if (!call) throw new Error("no write recorded")
  return writtenCredential.parse(stepArgs(call, step)[0])
}

/** What a written row's ciphertext holds, for the caller's credential. */
function decrypted(columns: { kind?: string; ciphertext?: string }) {
  return decryptCredentialSecret({
    id: CREDENTIAL_ID,
    userId: USER_ID,
    kind: columns.kind ?? "password",
    ciphertext: columns.ciphertext ?? "",
  })
}

/** Every string of a value, to check no secret part leaked into it. */
function serialized(value: unknown): string {
  return JSON.stringify(value)
}

const credentialTarget: LiveTarget = {
  kind: "ssh_credential",
  id: CREDENTIAL_ID,
  ownerId: USER_ID,
}
const published: LiveChange = { targets: [credentialTarget], topics: ["ssh"] }

beforeEach(() => {
  fakeDb.reset()
  resetLive()
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("sshCredential.list", () => {
  test("without the encryption key, says so and reads nothing", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    expect(await sshCredentialHandler.list({ context })).toEqual({
      enabled: false,
      credentials: [],
      shared: [],
    })
    expect(fakeDb.calls()).toEqual([])
  })

  test("lists the own credentials with their servers and no secret part, then the shared ones with their reference", async () => {
    const own = storedRow()
    const ana = userRow({ id: "ana-id", name: "Ana" })
    const shared = sshCredentialRow({
      id: "00000000-0000-4000-8000-0000000000c2",
      userId: ana.id,
      name: "root-key",
      kind: "key",
      ciphertext: encryptCredentialSecret(
        { kind: "key", privateKey: PLAIN_KEY, passphrase: null },
        { id: "00000000-0000-4000-8000-0000000000c2", userId: ana.id }
      ),
    })
    fakeDb.queue("query.sshCredential.findMany", [withShares(own, [equipo])])
    fakeDb.queue(
      "select",
      [
        { id: "server-1", name: "web-1", credentialId: CREDENTIAL_ID },
        { id: "server-2", name: "db-1", credentialId: null },
      ],
      [
        {
          credential: shared,
          organization: { id: equipo.id, name: equipo.name, slug: equipo.slug },
          ownerName: "Ana",
        },
      ]
    )

    const listed = await sshCredentialHandler.list({ context })

    expect(listed.credentials[0]).toMatchObject({
      name: "deploy",
      kind: "password",
      unreadable: false,
      organizations: [{ id: "org-equipo", name: "Equipo docs" }],
      servers: [{ id: "server-1", name: "web-1" }],
    })
    expect(listed.shared[0]).toMatchObject({
      name: "root-key",
      kind: "key",
      ownerName: "Ana",
      reference: "equipo-docs/root-key",
    })
    expect(serialized(listed)).not.toContain(PASSWORD)
    expect(serialized(listed)).not.toContain("PRIVATE KEY")
  })

  test("accepts an API key", async () => {
    fakeDb.queue("query.sshCredential.findMany", [])
    fakeDb.queue("select", [], [])

    const listed = await call(sshCredentialRouter.list, undefined, {
      context: apiKeyContext(),
    })

    expect(listed).toEqual({ enabled: true, credentials: [], shared: [] })
  })

  test("marks a credential encrypted under another key as unreadable", async () => {
    const row = storedRow()
    testEnv.SECRETS_ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64")
    fakeDb.queue("query.sshCredential.findMany", [withShares(row)])
    fakeDb.queue("select", [], [])

    const { credentials } = await sshCredentialHandler.list({ context })

    expect(credentials[0]?.unreadable).toBe(true)
  })
})

describe("sshCredential.create", () => {
  const password = {
    name: "deploy",
    description: null,
    username: "deploy",
    secret: { kind: "password" as const, password: "s3cr3t-nuevo" },
  }

  test("only from a browser session", async () => {
    await expectErrorCode(
      call(sshCredentialRouter.create, password, { context: apiKeyContext() }),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("is SERVICE_UNAVAILABLE without the encryption key", async () => {
    testEnv.SECRETS_ENCRYPTION_KEY = undefined

    await expectErrorCode(
      sshCredentialHandler.create({ context, input: password }),
      "SERVICE_UNAVAILABLE"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("a taken name is CONFLICT and nothing is written", async () => {
    fakeDb.queue("select", [{ id: "other" }])

    await expectErrorCode(
      sshCredentialHandler.create({ context, input: password }),
      "CONFLICT"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("stores a password encrypted for the new row and returns none of it", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [storedRow()])

    const created = await sshCredentialHandler.create({
      context,
      input: password,
    })

    const columns = written(fakeDb.calls("insert")[0], "values")
    expect(columns.ciphertext).not.toContain("s3cr3t-nuevo")
    expect(
      decryptCredentialSecret({
        id: columns.id ?? "",
        userId: USER_ID,
        kind: "password",
        ciphertext: columns.ciphertext ?? "",
      })
    ).toEqual({ kind: "password", password: "s3cr3t-nuevo" })
    expect(columns.publicKeyFingerprint).toBeNull()
    expect(serialized(created)).not.toContain("s3cr3t-nuevo")
    expect(liveCalls.published).toEqual([published])
  })

  test("a key credential stores its public key's fingerprint and whether it has a passphrase", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("insert", [storedRow()])

    await sshCredentialHandler.create({
      context,
      input: {
        ...password,
        secret: {
          kind: "key",
          privateKey: ENCRYPTED_KEY,
          passphrase: KEY_PASSPHRASE,
        },
      },
    })

    const columns = written(fakeDb.calls("insert")[0], "values")
    expect(columns.kind).toBe("key")
    expect(columns.hasPassphrase).toBe(true)
    expect(columns.publicKeyFingerprint).toStartWith("SHA256:")
  })

  test("an encrypted key without its passphrase is BAD_REQUEST and nothing is read or written", async () => {
    await expectErrorCode(
      sshCredentialHandler.create({
        context,
        input: {
          ...password,
          secret: { kind: "key", privateKey: ENCRYPTED_KEY, passphrase: null },
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("a wrong passphrase or a text that isn't a key is BAD_REQUEST", async () => {
    await expectErrorCode(
      sshCredentialHandler.create({
        context,
        input: {
          ...password,
          secret: {
            kind: "key",
            privateKey: ENCRYPTED_KEY,
            passphrase: "otra-frase",
          },
        },
      }),
      "BAD_REQUEST"
    )
    await expectErrorCode(
      sshCredentialHandler.create({
        context,
        input: {
          ...password,
          secret: {
            kind: "key",
            privateKey: "no es una clave",
            passphrase: null,
          },
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("insert")).toEqual([])
  })
})

describe("sshCredential.update", () => {
  test("another user's credential is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.sshCredential.findFirst", undefined)

    await expectErrorCode(
      sshCredentialHandler.update({
        context,
        input: { id: CREDENTIAL_ID, description: "otra" },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("update")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("without a secret the stored password is left alone", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("update", [storedRow()])
    fakeDb.queue("select", [])

    await sshCredentialHandler.update({
      context,
      input: { id: CREDENTIAL_ID, username: "otro" },
    })

    const columns = written(fakeDb.calls("update")[0], "set")
    expect(columns.username).toBe("otro")
    expect(columns.ciphertext).toBeUndefined()
    expect(liveCalls.published).toEqual([published])
  })

  test("a password secret without a password keeps the stored one", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("update", [storedRow()])
    fakeDb.queue("select", [])

    await sshCredentialHandler.update({
      context,
      input: { id: CREDENTIAL_ID, secret: { kind: "password" } },
    })

    const columns = written(fakeDb.calls("update")[0], "set")
    expect(decrypted(columns)).toEqual({ kind: "password", password: PASSWORD })
  })

  test("changing a password credential to a key needs the key: BAD_REQUEST and nothing is written", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))

    await expectErrorCode(
      sshCredentialHandler.update({
        context,
        input: { id: CREDENTIAL_ID, secret: { kind: "key" } },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a new passphrase alone keeps the stored key and is checked against it", async () => {
    const keyRow = storedRow({
      kind: "key",
      privateKey: ENCRYPTED_KEY,
      passphrase: KEY_PASSPHRASE,
    })
    fakeDb.queue("query.sshCredential.findFirst", withShares(keyRow))

    await expectErrorCode(
      sshCredentialHandler.update({
        context,
        input: {
          id: CREDENTIAL_ID,
          secret: { kind: "key", passphrase: "otra-frase" },
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("renaming onto a name shared with one of its organizations is CONFLICT", async () => {
    fakeDb.queue(
      "query.sshCredential.findFirst",
      withShares(storedRow(), [equipo])
    )
    fakeDb.queue("select", [], [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      sshCredentialHandler.update({
        context,
        input: { id: CREDENTIAL_ID, name: "root-key" },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })
})

describe("sshCredential.delete", () => {
  test("another user's credential is NOT_FOUND", async () => {
    fakeDb.queue("query.sshCredential.findFirst", undefined)

    await expectErrorCode(
      sshCredentialHandler.delete({ context, input: { id: CREDENTIAL_ID } }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("delete")).toEqual([])
  })

  test("one of the caller's servers using it is CONFLICT and nothing is deleted", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("select", [
      { id: "server-1", name: "web-1", credentialId: CREDENTIAL_ID },
      { id: "server-2", name: "db-1", credentialId: CREDENTIAL_ID },
    ])

    await expectErrorCode(
      sshCredentialHandler.delete({ context, input: { id: CREDENTIAL_ID } }),
      "CONFLICT"
    )
    expect(fakeDb.calls("delete")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("deletes it when only other users' servers use it, telling who saw it before", async () => {
    setLiveAudience([USER_ID, "luis-id"])
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("select", [
      { id: "server-2", name: "db-1", credentialId: "other-credential" },
    ])
    fakeDb.queue("delete", [{ id: CREDENTIAL_ID }])

    expect(
      await sshCredentialHandler.delete({
        context,
        input: { id: CREDENTIAL_ID },
      })
    ).toEqual({ id: CREDENTIAL_ID, success: true })
    expect(fakeDb.calls("delete")).toHaveLength(1)
    expect(liveCalls.audience).toEqual([[credentialTarget]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "luis-id"], topics: ["ssh"] },
    ])
  })
})

describe("sshCredential.share", () => {
  test("only from a browser session", async () => {
    await expectErrorCode(
      call(
        sshCredentialRouter.share,
        { id: CREDENTIAL_ID, organizationIds: [] },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("an organization the owner isn't in is NOT_FOUND and the sharing stays", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      sshCredentialHandler.share({
        context,
        input: { id: CREDENTIAL_ID, organizationIds: ["ajena"] },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("a name another credential already shares with the organization is CONFLICT", async () => {
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [{ organizationName: "Equipo docs" }])

    await expectErrorCode(
      sshCredentialHandler.share({
        context,
        input: { id: CREDENTIAL_ID, organizationIds: ["org-equipo"] },
      }),
      "CONFLICT"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
  })

  test("replaces the shares in one transaction, telling who saw it before and who sees it after", async () => {
    setLiveAudience([USER_ID, "marta-id"])
    fakeDb.queue("query.sshCredential.findFirst", withShares(storedRow()))
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("select", [], [])
    fakeDb.queue("delete", [])
    fakeDb.queue("insert", [])

    const shared = await sshCredentialHandler.share({
      context,
      input: { id: CREDENTIAL_ID, organizationIds: ["org-equipo"] },
    })

    expect(fakeDb.calls("transaction")).toHaveLength(1)
    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual([
      { credentialId: CREDENTIAL_ID, organizationId: "org-equipo" },
    ])
    expect(shared.organizations.map((each) => each.slug)).toEqual([
      "equipo-docs",
    ])
    expect(liveCalls.audience).toEqual([[credentialTarget]])
    expect(liveCalls.published).toEqual([
      { users: [USER_ID, "marta-id"], ...published },
    ])
  })
})
