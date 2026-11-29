import { beforeEach, describe, expect, test } from "bun:test"
import { sshCredentialRow } from "@nonete/db/testing"
import { decryptValues, encryptValues } from "#lib/crypto/cipher"
import { createMasker } from "#lib/http/mask"
import {
  decryptCredentialSecret,
  encryptCredentialSecret,
  loginOf,
  maskedValuesOf,
} from "#shared/ssh/credential-secret"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { PLAIN_KEY } from "#tests/fixtures/ssh"

const KEY = Buffer.alloc(32, 7).toString("base64")
const row = sshCredentialRow()

beforeEach(() => {
  resetEnv()
  testEnv.SECRETS_ENCRYPTION_KEY = KEY
})

describe("credential secrets", () => {
  test("a key with its passphrase decrypts back for the same row", () => {
    const secret = {
      kind: "key" as const,
      privateKey: PLAIN_KEY,
      passphrase: "frase",
    }
    const ciphertext = encryptCredentialSecret(secret, row)

    expect(
      decryptCredentialSecret({ ...row, kind: "key", ciphertext })
    ).toEqual(secret)
    expect(
      loginOf({ ...row, kind: "key", ciphertext, username: "root" })
    ).toEqual({ ...secret, username: "root" })
  })

  test("doesn't decrypt as a secret of the same id and owner, nor the other way", () => {
    const ciphertext = encryptCredentialSecret(
      { kind: "password", password: "s3cr3t" },
      row
    )
    expect(
      decryptValues(ciphertext, { secretId: row.id, userId: row.userId })
    ).toBeNull()

    const asSecret = encryptValues(
      { password: "s3cr3t" },
      { secretId: row.id, userId: row.userId }
    )
    expect(decryptCredentialSecret({ ...row, ciphertext: asSecret })).toBeNull()
  })

  test("a row whose kind doesn't match what it holds is unreadable", () => {
    const ciphertext = encryptCredentialSecret(
      { kind: "password", password: "s3cr3t" },
      row
    )

    expect(
      decryptCredentialSecret({ ...row, kind: "key", ciphertext })
    ).toBeNull()
  })
})

describe("maskedValuesOf", () => {
  test("masks the password", () => {
    const mask = createMasker(
      maskedValuesOf({ kind: "password", password: "s3cr3t-largo" })
    )

    expect(mask("pw: s3cr3t-largo")).toBe("pw: [secret]")
  })

  test("masks the passphrase and every long line of the key, not short ones", () => {
    const mask = createMasker(
      maskedValuesOf({
        kind: "key",
        privateKey: PLAIN_KEY,
        passphrase: "frase-de-paso",
      })
    )
    const keyLine = PLAIN_KEY.split("\n")[1] ?? ""

    expect(mask(`${keyLine} frase-de-paso`)).toBe("[secret] [secret]")
    expect(mask("-----END")).toBe("-----END")
    expect(mask(PLAIN_KEY)).not.toContain(keyLine)
  })
})
