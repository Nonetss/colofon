import { beforeEach, describe, expect, test } from "bun:test"
import { openApiCredentialRow } from "@nonete/db/testing"
import { encryptValues } from "#lib/crypto/cipher"
import { createMasker } from "#lib/http/mask"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  type ApiCredentialSecret,
  applicationOf,
  columnsOf,
  decryptApiCredential,
  encryptApiCredential,
} from "#v1/openapi/credential/secret"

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
    {
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: "clave-larga" },
        { location: "header", name: "X-Api-Secret", value: "secreto-largo" },
        { location: "query", name: "org", value: "acme-org" },
      ],
    },
    {
      kind: "oauth2",
      tokenUrl:
        "https://sso.acme.lan/realms/master/protocol/openid-connect/token",
      clientId: "colofon",
      clientSecret: "secreto-largo",
      scope: "openid",
      clientAuth: "basic",
    },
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
      parts: null,
      tokenUrl: null,
      scope: null,
      clientAuth: null,
    })
  })

  test("a custom credential keeps its parts' places in plain columns", () => {
    const columns = columnsOf({
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: "v" },
        { location: "query", name: "org", value: "w" },
      ],
    })

    expect(columns.parts).toEqual([
      { location: "header", name: "X-Api-Key" },
      { location: "query", name: "org" },
    ])
    expect(JSON.stringify(columns)).not.toContain('"v"')
  })

  test("a custom row missing a part's value is unreadable", () => {
    const custom = stored({
      kind: "custom",
      parts: [{ location: "header", name: "X-Api-Key", value: "clave-larga" }],
    })

    expect(
      decryptApiCredential({
        ...custom,
        parts: [
          { location: "header", name: "X-Api-Key" },
          { location: "header", name: "X-Api-Secret" },
        ],
      })
    ).toBeNull()
    expect(decryptApiCredential({ ...custom, parts: null })).toBeNull()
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

  test("an oauth2 client keeps only its secret in the ciphertext", () => {
    const columns = columnsOf({
      kind: "oauth2",
      tokenUrl: "https://sso.acme.lan/token",
      clientId: "colofon",
      clientSecret: "secreto-largo",
      scope: null,
      clientAuth: "body",
    })

    expect(columns).toEqual({
      kind: "oauth2",
      headerName: null,
      paramName: null,
      username: "colofon",
      parts: null,
      tokenUrl: "https://sso.acme.lan/token",
      scope: null,
      clientAuth: "body",
    })
  })

  test("an oauth2 row without its token URL or client authentication is unreadable", () => {
    const oauth2 = stored({
      kind: "oauth2",
      tokenUrl: "https://sso.acme.lan/token",
      clientId: "colofon",
      clientSecret: "secreto-largo",
      scope: null,
      clientAuth: "body",
    })

    expect(decryptApiCredential({ ...oauth2, tokenUrl: null })).toBeNull()
    expect(decryptApiCredential({ ...oauth2, clientAuth: null })).toBeNull()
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

    expect(applied.headers).toEqual([
      { name: "authorization", value: "Bearer token-largo" },
    ])
    expect(applied.query).toEqual([])
    expect(createMasker(applied.masked, "credential")("x token-largo")).toBe(
      "x [credential:grafana]"
    )
  })

  test("header sets its header, lowercase", () => {
    const applied = applicationOf(
      { kind: "header", headerName: "X-Api-Key", value: "valor-largo" },
      "grafana"
    )

    expect(applied.headers).toEqual([
      { name: "x-api-key", value: "valor-largo" },
    ])
  })

  test("query sets its parameter and no header", () => {
    const applied = applicationOf(
      { kind: "query", paramName: "api_key", value: "valor-largo" },
      "tiempo"
    )

    expect(applied.headers).toEqual([])
    expect(applied.query).toEqual([{ name: "api_key", value: "valor-largo" }])
  })

  test("basic sends the Base64 of user:password and masks it, the password and the user", () => {
    const applied = applicationOf(
      { kind: "basic", username: "ana-user", password: "contraseña" },
      "npm"
    )
    const encoded = Buffer.from("ana-user:contraseña").toString("base64")

    expect(applied.headers).toEqual([
      { name: "authorization", value: `Basic ${encoded}` },
    ])
    const mask = createMasker(applied.masked, "credential")
    const masked = mask(`${encoded} contraseña ana-user`)
    expect(masked).not.toContain(encoded)
    expect(masked).not.toContain("contraseña")
    expect(masked).not.toContain("ana-user")
  })

  test("custom sets every header and query parameter and masks every value", () => {
    const applied = applicationOf(
      {
        kind: "custom",
        parts: [
          { location: "header", name: "X-Api-Key", value: "clave-larga" },
          { location: "header", name: "X-Api-Secret", value: "secreto-largo" },
          { location: "query", name: "org", value: "acme-org" },
        ],
      },
      "komodo"
    )

    expect(applied.headers).toEqual([
      { name: "x-api-key", value: "clave-larga" },
      { name: "x-api-secret", value: "secreto-largo" },
    ])
    expect(applied.query).toEqual([{ name: "org", value: "acme-org" }])
    const mask = createMasker(applied.masked, "credential")
    expect(mask("clave-larga secreto-largo acme-org")).toBe(
      "[credential:komodo] [credential:komodo] [credential:komodo]"
    )
  })
})
