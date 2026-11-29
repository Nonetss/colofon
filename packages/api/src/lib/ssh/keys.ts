import { createHash } from "node:crypto"
import { utils } from "ssh2"

// SSH keys as the client reads them: a host key's fingerprint and
// algorithm, and a private key parsed from its text, refused when it can't
// be read or its passphrase is wrong.

/** `SHA256:` and the unpadded Base64 digest of a key blob, as OpenSSH prints it. */
export function fingerprintOf(keyBlob: Buffer): string {
  const digest = createHash("sha256").update(keyBlob).digest("base64")
  return `SHA256:${digest.replace(/=+$/, "")}`
}

export function algorithmOf(keyBlob: Buffer): string | null {
  const parsed = utils.parseKey(keyBlob)
  if (parsed instanceof Error || Array.isArray(parsed)) return null
  return parsed.type
}

export type ParsedPrivateKey =
  | { ok: true; fingerprint: string; algorithm: string }
  | { ok: false; reason: "invalid" | "needs-passphrase" | "bad-passphrase" }

/**
 * Whether `text` is a private key ssh2 can log in with, unlocked by
 * `passphrase` when it is encrypted, and its public key's fingerprint.
 */
export function parsePrivateKey(
  text: string,
  passphrase: string | null
): ParsedPrivateKey {
  const parsed = utils.parseKey(text, passphrase ?? undefined)
  if (parsed instanceof Error) {
    if (/no passphrase/i.test(parsed.message)) {
      return { ok: false, reason: "needs-passphrase" }
    }
    if (/passphrase/i.test(parsed.message)) {
      return { ok: false, reason: "bad-passphrase" }
    }
    return { ok: false, reason: "invalid" }
  }
  if (Array.isArray(parsed) || !parsed.isPrivateKey()) {
    return { ok: false, reason: "invalid" }
  }
  return {
    ok: true,
    fingerprint: fingerprintOf(parsed.getPublicSSH()),
    algorithm: parsed.type,
  }
}
