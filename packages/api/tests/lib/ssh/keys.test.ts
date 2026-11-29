import { describe, expect, test } from "bun:test"
import { createHash } from "node:crypto"
import { fingerprintOf, parsePrivateKey } from "#lib/ssh/keys"
import { ENCRYPTED_KEY, KEY_PASSPHRASE, PLAIN_KEY } from "#tests/fixtures/ssh"

describe("fingerprintOf", () => {
  test("is SHA256: and the unpadded Base64 digest, as OpenSSH prints it", () => {
    const blob = Buffer.from("a host key blob")
    const digest = createHash("sha256").update(blob).digest("base64")

    expect(fingerprintOf(blob)).toBe(`SHA256:${digest.replace(/=+$/, "")}`)
    expect(fingerprintOf(blob)).not.toContain("=")
  })
})

describe("parsePrivateKey", () => {
  test("reads an unencrypted key and its public key's fingerprint", () => {
    const parsed = parsePrivateKey(PLAIN_KEY, null)

    expect(parsed).toMatchObject({ ok: true, algorithm: "ssh-rsa" })
    if (parsed.ok) expect(parsed.fingerprint).toStartWith("SHA256:")
  })

  test("an encrypted key needs its passphrase, and a wrong one is told apart", () => {
    expect(parsePrivateKey(ENCRYPTED_KEY, null)).toEqual({
      ok: false,
      reason: "needs-passphrase",
    })
    expect(parsePrivateKey(ENCRYPTED_KEY, "otra-frase")).toEqual({
      ok: false,
      reason: "bad-passphrase",
    })
    expect(parsePrivateKey(ENCRYPTED_KEY, KEY_PASSPHRASE).ok).toBe(true)
  })

  test("a text that isn't a private key is invalid", () => {
    expect(parsePrivateKey("no es una clave", null)).toEqual({
      ok: false,
      reason: "invalid",
    })
  })
})
