import { beforeEach, describe, expect, test } from "bun:test"
import { openApiCredentialRow } from "@nonete/db/testing"
import { ORPCError } from "@orpc/server"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import {
  columnsOf,
  encryptApiCredential,
  type OAuth2Secret,
} from "#v1/openapi/credential/secret"
import { mergedSecret } from "#v1/openapi/credential/stored"

const KEY = Buffer.alloc(32, 7).toString("base64")
const TOKEN_URL =
  "https://sso.acme.lan/realms/master/protocol/openid-connect/token"

const client: OAuth2Secret = {
  kind: "oauth2",
  tokenUrl: TOKEN_URL,
  clientId: "colofon",
  clientSecret: "secreto-largo",
  scope: "openid",
  clientAuth: "basic",
}

/** The stored row of `secret`. */
function storedRow(secret = client) {
  const row = openApiCredentialRow()
  return {
    ...row,
    ...columnsOf(secret),
    ciphertext: encryptApiCredential(secret, row),
  }
}

/** The refusal's message `work` throws. */
function refusal(work: () => unknown): string {
  try {
    work()
  } catch (error) {
    if (error instanceof ORPCError) return `${error.code}: ${error.message}`
    throw error
  }
  throw new Error("expected a refusal")
}

beforeEach(() => {
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("an oauth2 credential under an update", () => {
  test("what the update leaves out keeps the stored client, secret included", () => {
    expect(mergedSecret({ kind: "oauth2" }, storedRow())).toEqual(client)
  })

  test("writes what it gives, and a null scope clears it", () => {
    expect(
      mergedSecret(
        { kind: "oauth2", clientId: "otro", scope: null, clientAuth: "body" },
        storedRow()
      )
    ).toEqual({ ...client, clientId: "otro", scope: null, clientAuth: "body" })
  })

  test("a new token URL refuses the stored secret", () => {
    expect(
      refusal(() =>
        mergedSecret(
          { kind: "oauth2", tokenUrl: "https://otro.example/token" },
          storedRow()
        )
      )
    ).toBe(
      "BAD_REQUEST: Escribe el client secret: la URL del token cambió y el guardado no se envía a otra"
    )
  })

  test("a new token URL with its secret is written", () => {
    expect(
      mergedSecret(
        {
          kind: "oauth2",
          tokenUrl: "https://otro.example/token",
          clientSecret: "nuevo-secreto",
        },
        storedRow()
      )
    ).toEqual({
      ...client,
      tokenUrl: "https://otro.example/token",
      clientSecret: "nuevo-secreto",
    })
  })

  test("a new oauth2 credential needs it all, the body being the default", () => {
    expect(
      refusal(() => mergedSecret({ kind: "oauth2", tokenUrl: TOKEN_URL }, null))
    ).toBe("BAD_REQUEST: Escribe el client id")
    expect(
      refusal(() =>
        mergedSecret(
          { kind: "oauth2", tokenUrl: TOKEN_URL, clientId: "colofon" },
          null
        )
      )
    ).toBe("BAD_REQUEST: Escribe el client secret: no hay uno guardado")
    expect(
      mergedSecret(
        {
          kind: "oauth2",
          tokenUrl: TOKEN_URL,
          clientId: "colofon",
          clientSecret: "s3cr3t-largo",
        },
        null
      )
    ).toEqual({
      kind: "oauth2",
      tokenUrl: TOKEN_URL,
      clientId: "colofon",
      clientSecret: "s3cr3t-largo",
      scope: null,
      clientAuth: "body",
    })
  })

  test("changing to oauth2 from another kind keeps nothing of it", () => {
    const bearer = openApiCredentialRow()
    const row = {
      ...bearer,
      ...columnsOf({ kind: "basic", username: "colofon", password: "clave" }),
      ciphertext: encryptApiCredential(
        { kind: "basic", username: "colofon", password: "clave" },
        bearer
      ),
    }

    expect(
      refusal(() =>
        mergedSecret(
          { kind: "oauth2", tokenUrl: TOKEN_URL, clientId: "colofon" },
          row
        )
      )
    ).toBe("BAD_REQUEST: Escribe el client secret: no hay uno guardado")
  })
})
