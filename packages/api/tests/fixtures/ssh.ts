import { generateKeyPairSync } from "node:crypto"
import type {
  SshClient,
  SshHostKey,
  SshLogin,
  SshRunRequest,
  SshRunResult,
  SshTarget,
} from "#lib/ssh/client"

// SSH test support: private keys generated per run (no key is committed) and
// a fake `SshClient` that records what it was asked and answers what the test
// set, without opening a socket.

function rsaKey(passphrase: string | null): string {
  if (passphrase === null) {
    return generateKeyPairSync("rsa", {
      modulusLength: 1024,
      privateKeyEncoding: { type: "pkcs1", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    }).privateKey
  }
  return generateKeyPairSync("rsa", {
    modulusLength: 1024,
    privateKeyEncoding: {
      type: "pkcs1",
      format: "pem",
      cipher: "aes-256-cbc",
      passphrase,
    },
    publicKeyEncoding: { type: "spki", format: "pem" },
  }).privateKey
}

/** An unencrypted RSA private key in PEM. */
export const PLAIN_KEY = rsaKey(null)
export const KEY_PASSPHRASE = "frase-de-paso"
/** An RSA private key encrypted with `KEY_PASSPHRASE`. */
export const ENCRYPTED_KEY = rsaKey(KEY_PASSPHRASE)

export const HOST_FINGERPRINT =
  "SHA256:I520qRN87MRSrUtwVFKCqMuJFs9m1UzuW8O2DcReEE8"

export type FakeSshRun = {
  target: SshTarget
  login: SshLogin
  request: SshRunRequest
}

export type FakeSshClient = SshClient & {
  runs: FakeSshRun[]
  scans: { host: string; port: number }[]
  /** What the next `run` resolves to, or the error it rejects with. */
  nextRun: SshRunResult | Error
  /** What the next `scanHostKey` resolves to, or the error it rejects with. */
  nextScan: SshHostKey | Error
}

export function ranResult(overrides: Partial<SshRunResult> = {}): SshRunResult {
  return {
    exitCode: 0,
    signal: null,
    stdout: "",
    stderr: "",
    stdoutTruncated: false,
    stderrTruncated: false,
    timedOut: false,
    durationMs: 40,
    ...overrides,
  }
}

export function createFakeSshClient(): FakeSshClient {
  const fake: FakeSshClient = {
    runs: [],
    scans: [],
    nextRun: ranResult(),
    nextScan: { algorithm: "ssh-ed25519", fingerprint: HOST_FINGERPRINT },
    async run(target, login, request) {
      fake.runs.push({ target, login, request })
      if (fake.nextRun instanceof Error) throw fake.nextRun
      return fake.nextRun
    },
    async scanHostKey(host, port) {
      fake.scans.push({ host, port })
      if (fake.nextScan instanceof Error) throw fake.nextScan
      return fake.nextScan
    },
  }
  return fake
}
