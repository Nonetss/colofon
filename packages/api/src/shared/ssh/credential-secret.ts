import type { SshCredential } from "@nonete/db/schema"
import {
  decryptValues,
  encryptValues,
  type SecretBinding,
  type SecretValues,
} from "#lib/crypto/cipher"
import type { SshLogin } from "#lib/ssh/client"

// A credential's secret parts and their ciphertext: the password, or the
// private key and its passphrase, encrypted together as one JSON object
// bound to the row, its owner and the `ssh-credential` purpose.

export type CredentialSecret =
  | { kind: "password"; password: string }
  | { kind: "key"; privateKey: string; passphrase: string | null }

const PURPOSE = "ssh-credential"

function bindingOf(row: { id: string; userId: string }): SecretBinding {
  return { secretId: row.id, userId: row.userId, purpose: PURPOSE }
}

function valuesOf(secret: CredentialSecret): SecretValues {
  if (secret.kind === "password") return { password: secret.password }
  if (secret.passphrase === null) return { privateKey: secret.privateKey }
  return { privateKey: secret.privateKey, passphrase: secret.passphrase }
}

export function encryptCredentialSecret(
  secret: CredentialSecret,
  row: { id: string; userId: string }
): string {
  return encryptValues(valuesOf(secret), bindingOf(row))
}

function passphraseOf(values: SecretValues): string | null {
  const passphrase = values.passphrase
  if (passphrase === undefined) return null
  return passphrase
}

/** The secret parts `row` holds, or `null` when they can't be decrypted. */
export function decryptCredentialSecret(
  row: Pick<SshCredential, "id" | "userId" | "kind" | "ciphertext">
): CredentialSecret | null {
  const values = decryptValues(row.ciphertext, bindingOf(row))
  if (values === null) return null
  if (row.kind === "password") {
    const password = values.password
    if (password === undefined) return null
    return { kind: "password", password }
  }
  const privateKey = values.privateKey
  if (row.kind !== "key" || privateKey === undefined) return null
  return { kind: "key", privateKey, passphrase: passphraseOf(values) }
}

/** How to log in with `row`, or `null` when it is unreadable. */
export function loginOf(
  row: Pick<SshCredential, "id" | "userId" | "kind" | "ciphertext" | "username">
): SshLogin | null {
  const secret = decryptCredentialSecret(row)
  if (secret === null) return null
  return { ...secret, username: row.username }
}

/** The values the output of a command run with `secret` must hide. */
export function maskedValuesOf(
  secret: CredentialSecret
): { label: null; text: string }[] {
  if (secret.kind === "password") {
    return [{ label: null, text: secret.password }]
  }
  const lines = secret.privateKey
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 16)
    .map((text) => ({ label: null, text }))
  if (secret.passphrase === null) return lines
  return [{ label: null, text: secret.passphrase }, ...lines]
}
