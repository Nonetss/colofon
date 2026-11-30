import { Client, type ClientChannel } from "ssh2"
import { SshAuthPlan } from "#lib/ssh/auth"
import { algorithmOf, fingerprintOf } from "#lib/ssh/keys"

// The SSH client behind the SSH servers: one connection per call, the host
// key checked before anything is sent, the login tried with every method the
// credential answers that the server offers (`#lib/ssh/auth`), a command run
// without a terminal, its
// output read up to a cap and the connection closed when it ends or the time
// runs out. Every failure becomes an `SshFailure` whose message, in Spanish,
// never holds a password or a key. Tests replace the whole `SshClient`.

/** Where to connect and the host key fingerprint it must present. */
export type SshTarget = {
  host: string
  port: number
  hostKeyFingerprint: string
}

/** How to log in; a credential's decrypted parts. */
export type SshLogin =
  | { kind: "password"; username: string; password: string }
  | {
      kind: "key"
      username: string
      privateKey: string
      passphrase: string | null
    }

export type SshRunRequest = {
  command: string
  stdin: string | null
  timeoutMs: number
}

export type SshRunResult = {
  exitCode: number | null
  signal: string | null
  stdout: string
  stderr: string
  stdoutTruncated: boolean
  stderrTruncated: boolean
  timedOut: boolean
  durationMs: number
}

export type SshHostKey = { algorithm: string | null; fingerprint: string }

export type SshFailureReason = "unreachable" | "host-key" | "login" | "failed"

/** Why a connection or a command failed, safe to show and to log. */
export class SshFailure extends Error {
  readonly reason: SshFailureReason
  constructor(reason: SshFailureReason, message: string) {
    super(message)
    this.name = "SshFailure"
    this.reason = reason
  }
}

export type SshClient = {
  run(
    target: SshTarget,
    login: SshLogin,
    request: SshRunRequest
  ): Promise<SshRunResult>
  scanHostKey(host: string, port: number): Promise<SshHostKey>
}

/** How long reaching the server and its handshake may take. */
export const CONNECT_TIMEOUT_MS = 10_000

/** How much of each output stream is kept. */
export const MAX_STREAM_BYTES = 64 * 1024

/** A stream's text read up to `MAX_STREAM_BYTES`, the rest only noticed. */
class CappedText {
  private readonly chunks: Buffer[] = []
  private size = 0
  truncated = false

  push(chunk: Buffer): void {
    const room = MAX_STREAM_BYTES - this.size
    if (room <= 0) {
      this.truncated = true
      return
    }
    if (chunk.length > room) this.truncated = true
    const kept = chunk.subarray(0, room)
    this.chunks.push(kept)
    this.size += kept.length
  }

  text(): string {
    return Buffer.concat(this.chunks).toString("utf8")
  }
}

function toBuffer(chunk: unknown): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk
  return Buffer.from(String(chunk), "utf8")
}

function where(target: { host: string; port: number }): string {
  return `${target.host}:${target.port}`
}

/** The Spanish failure for an error ssh2 raised before the session opened. */
function connectFailure(
  error: Error & { level?: string },
  target: { host: string; port: number },
  hostKeyRejected: boolean,
  refusal: string
): SshFailure {
  if (hostKeyRejected) {
    return new SshFailure(
      "host-key",
      `La clave del servidor ${where(target)} no coincide con la guardada: su propietario tiene que comprobarla`
    )
  }
  if (error.level === "client-authentication") {
    return new SshFailure("login", refusal)
  }
  if (error.level === "client-timeout") {
    return new SshFailure(
      "unreachable",
      `No se ha podido conectar con ${where(target)}: no responde`
    )
  }
  if (error.level === "client-socket") {
    return new SshFailure(
      "unreachable",
      `No se ha podido conectar con ${where(target)}`
    )
  }
  return new SshFailure(
    "failed",
    `La conexión con ${where(target)} ha fallado durante la negociación SSH`
  )
}

function finished(
  stdout: CappedText,
  stderr: CappedText,
  outcome: {
    exitCode: number | null
    signal: string | null
    timedOut: boolean
  },
  started: number
): SshRunResult {
  return {
    ...outcome,
    stdout: stdout.text(),
    stderr: stderr.text(),
    stdoutTruncated: stdout.truncated,
    stderrTruncated: stderr.truncated,
    durationMs: Math.round(performance.now() - started),
  }
}

function signalName(signal: unknown): string | null {
  if (typeof signal !== "string" || signal === "") return null
  if (signal.startsWith("SIG")) return signal
  return `SIG${signal}`
}

function exitCodeOf(code: unknown): number | null {
  if (typeof code === "number") return code
  return null
}

function runOn(
  target: SshTarget,
  login: SshLogin,
  request: SshRunRequest
): Promise<SshRunResult> {
  return new Promise((resolve, reject) => {
    const client = new Client()
    const stdout = new CappedText()
    const stderr = new CappedText()
    const started = performance.now()
    const auth = new SshAuthPlan(login)
    let hostKeyRejected = false
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const settle = (outcome: () => void) => {
      if (settled) return
      settled = true
      if (timer !== undefined) clearTimeout(timer)
      client.end()
      outcome()
    }

    const onChannel = (channel: ClientChannel) => {
      timer = setTimeout(() => {
        settle(() =>
          resolve(
            finished(
              stdout,
              stderr,
              { exitCode: null, signal: null, timedOut: true },
              started
            )
          )
        )
      }, request.timeoutMs)
      channel.on("data", (chunk: unknown) => stdout.push(toBuffer(chunk)))
      channel.stderr.on("data", (chunk: unknown) =>
        stderr.push(toBuffer(chunk))
      )
      channel.on("close", (code: unknown, signal: unknown) => {
        settle(() =>
          resolve(
            finished(
              stdout,
              stderr,
              {
                exitCode: exitCodeOf(code),
                signal: signalName(signal),
                timedOut: false,
              },
              started
            )
          )
        )
      })
      if (request.stdin === null) channel.end()
      else channel.end(request.stdin)
    }

    client.on("ready", () => {
      client.exec(request.command, (error, channel) => {
        if (error) {
          settle(() =>
            reject(
              new SshFailure(
                "failed",
                `El servidor ${where(target)} no ha aceptado el comando`
              )
            )
          )
          return
        }
        onChannel(channel)
      })
    })
    client.on("error", (error: Error & { level?: string }) => {
      settle(() =>
        reject(
          connectFailure(
            error,
            target,
            hostKeyRejected,
            auth.refusal(where(target))
          )
        )
      )
    })
    client.on("close", () => {
      settle(() =>
        reject(
          new SshFailure(
            "failed",
            `El servidor ${where(target)} ha cerrado la conexión`
          )
        )
      )
    })
    client.connect({
      host: target.host,
      port: target.port,
      readyTimeout: CONNECT_TIMEOUT_MS,
      hostVerifier: (key: Buffer) => {
        const accepted = fingerprintOf(key) === target.hostKeyFingerprint
        if (!accepted) hostKeyRejected = true
        return accepted
      },
      username: login.username,
      authHandler: (methodsLeft) => auth.next(methodsLeft),
    })
  })
}

function scanOn(host: string, port: number): Promise<SshHostKey> {
  return new Promise((resolve, reject) => {
    const client = new Client()
    let seen: SshHostKey | null = null
    let settled = false
    const settle = (outcome: () => void) => {
      if (settled) return
      settled = true
      client.end()
      outcome()
    }
    const resolveSeen = () => {
      if (seen === null) return false
      const key = seen
      settle(() => resolve(key))
      return true
    }
    client.on("error", (error: Error & { level?: string }) => {
      if (resolveSeen()) return
      const place = where({ host, port })
      settle(() =>
        reject(
          connectFailure(
            error,
            { host, port },
            false,
            `El servidor ${place} ha rechazado el inicio de sesión`
          )
        )
      )
    })
    client.on("close", () => {
      if (resolveSeen()) return
      settle(() =>
        reject(
          new SshFailure(
            "unreachable",
            `No se ha podido leer la clave de ${where({ host, port })}`
          )
        )
      )
    })
    client.connect({
      host,
      port,
      readyTimeout: CONNECT_TIMEOUT_MS,
      // Nothing is sent after the key: the handshake stops here.
      username: "colofon-host-key-scan",
      hostVerifier: (key: Buffer) => {
        seen = { algorithm: algorithmOf(key), fingerprint: fingerprintOf(key) }
        return false
      },
    })
  })
}

/** The real client, over the `ssh2` package. */
export const defaultSshClient: SshClient = {
  run: runOn,
  scanHostKey: scanOn,
}
