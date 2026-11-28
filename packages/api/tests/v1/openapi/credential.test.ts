import { beforeEach, describe, expect, test } from "bun:test"
import { openApiCredentialRow } from "@nonete/db/testing"
import { encryptValues } from "#lib/cipher"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  type ApiCredentialSecret,
  applicationOf,
  columnsOf,
  decryptApiCredential,
  encryptApiCredential,
} from "#v1/openapi/credential"
import { createMasker } from "#v1/secret/request/mask"

const KEY = Buffer.alloc(32, 7).toString("base64")
const row = openApiCredentialRow()

/** `secret` as the row its columns and ciphertext would make. */
function stored(secret: ApiCredentialSecret, owner = row) {
  return {
    ...owner,
    ...columnsOf(secret),
    ciphertext: encryptApiCredential(secret, owner),
  }
}

beforeEach(() => {
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("API credential secrets", () => {
  const secrets: ApiCredentialSecret[] = [
    { kind: "bearer", token: "token-largo" },
    { kind: "header", headerName: "X-Api-Key", value: "valor-largo" },
    { kind: "query", paramName: "api_key", value: "valor-largo" },
    { kind: "basic", username: "ana", password: "contraseña" },
  ]

  for (const secret of secrets) {
    test(`a ${secret.kind} credential decrypts back for the same row`, () => {
      expect(decryptApiCredential(stored(secret))).toEqual(secret)
    })
  }

  test("only the secret part goes in the ciphertext", () => {
    const columns = columnsOf({
      kind: "header",
      headerName: "X-Api-Key",
      value: "v",
    })

    expect(columns).toEqual({
      kind: "header",
      headerName: "X-Api-Key",
      paramName: null,
      username: null,
    })
  })

  test("doesn't decrypt for another owner, nor as a secret or an SSH credential", () => {
    const secret: ApiCredentialSecret = { kind: "bearer", token: "token-largo" }
    const ciphertext = encryptApiCredential(secret, row)

    expect(
      decryptApiCredential({ ...stored(secret), userId: "otro", ciphertext })
    ).toBeNull()
    const asSecret = encryptValues(
      { token: "token-largo" },
      { secretId: row.id, userId: row.userId }
    )
    expect(
      decryptApiCredential({ ...stored(secret), ciphertext: asSecret })
    ).toBeNull()
    const asSsh = encryptValues(
      { token: "token-largo" },
      { secretId: row.id, userId: row.userId, purpose: "ssh-credential" }
    )
    expect(
      decryptApiCredential({ ...stored(secret), ciphertext: asSsh })
    ).toBeNull()
  })

  test("a row whose kind lost its column is unreadable", () => {
    const header = stored({
      kind: "header",
      headerName: "X-Api-Key",
      value: "valor-largo",
    })

    expect(decryptApiCredential({ ...header, headerName: null })).toBeNull()
  })
})

describe("applying a credential", () => {
  test("bearer sets Authorization and masks the token", () => {
    const applied = applicationOf(
      { kind: "bearer", token: "token-largo" },
      "grafana"
    )

    expect(applied.header).toEqual({
      name: "authorization",
      value: "Bearer token-largo",
    })
    expect(applied.query).toBeNull()
    expect(createMasker(applied.masked, "credential")("x token-largo")).toBe(
      "x [credential:grafana]"
    )
  })

  test("header sets its header, lowercase", () => {
    const applied = applicationOf(
      { kind: "header", headerName: "X-Api-Key", value: "valor-largo" },
      "grafana"
    )

    expect(applied.header).toEqual({ name: "x-api-key", value: "valor-largo" })
  })

  test("query sets its parameter and no header", () => {
    const applied = applicationOf(
      { kind: "query", paramName: "api_key", value: "valor-largo" },
      "tiempo"
    )

    expect(applied.header).toBeNull()
    expect(applied.query).toEqual({ name: "api_key", value: "valor-largo" })
  })

  test("basic sends the Base64 of user:password and masks it, the password and the user", () => {
    const applied = applicationOf(
      { kind: "basic", username: "ana-user", password: "contraseña" },
      "npm"
    )
    const encoded = Buffer.from("ana-user:contraseña").toString("base64")

    expect(applied.header).toEqual({
      name: "authorization",
      value: `Basic ${encoded}`,
    })
    const mask = createMasker(applied.masked, "credential")
    const masked = mask(`${encoded} contraseña ana-user`)
    expect(masked).not.toContain(encoded)
    expect(masked).not.toContain("contraseña")
    expect(masked).not.toContain("ana-user")
  })
})
