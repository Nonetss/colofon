import { db } from "@nonete/db"
import { sshServer, sshUsage } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import { createMasker } from "#lib/http/mask"
import {
  defaultSshClient,
  type SshClient,
  SshFailure,
  type SshRunResult,
} from "#lib/ssh/client"
import type { Viewer } from "#shared/api-keys/request"
import {
  decryptCredentialSecret,
  maskedValuesOf,
} from "#shared/ssh/credential-secret"
import { resolveServer, statusOf } from "#v1/ssh-server/store/access"

// The MCP `ssh` tool's pipeline: find the server the caller wrote (their own
// or one of a group shared with them), check that its owner may still use
// its credential, decrypt it, run the command on a fresh connection, mask
// the credential in the output and record the call for the server's owner.
// The credential exists decrypted only inside this function.

/** Who is calling: the request's user and the API key it came with. */
/** Who runs a command: the viewer and the API key they came with, if any. */
export type SshCaller = Viewer & { apiKeyId: string | null }

export type SshCommandInput = {
  server: string
  command: string
  stdin?: string
  timeoutSeconds?: number
}

export type SshCommandResult =
  | { ok: true; result: SshRunResult }
  | { ok: false; message: string }

/** How much of the command the log keeps. */
const LOGGED_COMMAND_LENGTH = 1000
const DEFAULT_TIMEOUT_SECONDS = 60

type UsageRecord = {
  caller: SshCaller
  server: { id: string; userId: string } | null
  serverName: string
  command: string
  outcome: "ran" | "timeout" | "refused" | "failed"
  exitCode: number | null
  signal: string | null
  detail: string | null
  durationMs: number | null
}

function serverColumns(server: UsageRecord["server"]) {
  if (server === null) return { serverId: null, serverOwnerId: null }
  return { serverId: server.id, serverOwnerId: server.userId }
}

async function recordUsage(record: UsageRecord): Promise<void> {
  await db.insert(sshUsage).values({
    userId: record.caller.userId,
    apiKeyId: record.caller.apiKeyId,
    ...serverColumns(record.server),
    serverName: record.serverName,
    command: record.command.slice(0, LOGGED_COMMAND_LENGTH),
    outcome: record.outcome,
    exitCode: record.exitCode,
    signal: record.signal,
    detail: record.detail,
    durationMs: record.durationMs,
  })
  if (record.server === null || record.outcome === "refused") return
  // By id alone: a member's call is a use of the owner's server too.
  await db
    .update(sshServer)
    .set({ lastUsedAt: new Date() })
    .where(eq(sshServer.id, record.server.id))
}

/** Why a resolved server can't run commands, or `null` when it can. */
function refusalOf(status: string, address: string): string | null {
  if (status === "no-credential") {
    return `The server ${address} has no credential: its owner has to pick one on /me/ssh.`
  }
  if (status === "credential-unavailable") {
    return `The credential of the server ${address} is no longer shared with its owner: they have to pick another one on /me/ssh.`
  }
  if (status === "credential-unreadable") {
    return `The credential of the server ${address} can't be decrypted: its owner has to save it again on /me/ssh.`
  }
  return null
}

function timeoutMsOf(input: SshCommandInput): number {
  if (input.timeoutSeconds === undefined) return DEFAULT_TIMEOUT_SECONDS * 1000
  return input.timeoutSeconds * 1000
}

/** Resolves, runs and records one command of `caller`'s. */
export async function runSshCommand(
  caller: SshCaller,
  input: SshCommandInput,
  client: SshClient = defaultSshClient
): Promise<SshCommandResult> {
  const refuse = async (
    server: UsageRecord["server"],
    detail: string
  ): Promise<SshCommandResult> => {
    await recordUsage({
      caller,
      server,
      serverName: input.server,
      command: input.command,
      outcome: "refused",
      exitCode: null,
      signal: null,
      detail,
      durationMs: null,
    })
    return { ok: false, message: detail }
  }

  const resolved = await resolveServer(caller, input.server)
  if (resolved === null) {
    return await refuse(
      null,
      `You have no SSH server ${input.server}: ssh_servers lists the ones you can use.`
    )
  }
  const { server } = resolved
  const { status, credential } = statusOf(server, resolved.available)
  const refusal = refusalOf(status, input.server)
  if (refusal !== null) return await refuse(server, refusal)
  const secret =
    credential === null ? null : decryptCredentialSecret(credential.credential)
  if (credential === null || secret === null) {
    return await refuse(
      server,
      `The credential of the server ${input.server} can't be decrypted.`
    )
  }

  const mask = createMasker(maskedValuesOf(secret))
  const loggedCommand = mask(input.command)
  const started = performance.now()
  try {
    const result = await client.run(
      {
        host: server.host,
        port: server.port,
        hostKeyFingerprint: server.hostKeyFingerprint,
      },
      { ...secret, username: credential.credential.username },
      {
        command: input.command,
        stdin: input.stdin ?? null,
        timeoutMs: timeoutMsOf(input),
      }
    )
    const outcome = result.timedOut ? "timeout" : "ran"
    await recordUsage({
      caller,
      server,
      serverName: input.server,
      command: loggedCommand,
      outcome,
      exitCode: result.exitCode,
      signal: result.signal,
      detail: null,
      durationMs: result.durationMs,
    })
    return {
      ok: true,
      result: {
        ...result,
        stdout: mask(result.stdout),
        stderr: mask(result.stderr),
      },
    }
  } catch (error) {
    if (!(error instanceof SshFailure)) throw error
    const message = mask(error.message)
    await recordUsage({
      caller,
      server,
      serverName: input.server,
      command: loggedCommand,
      outcome: "failed",
      exitCode: null,
      signal: null,
      detail: message,
      durationMs: Math.round(performance.now() - started),
    })
    return { ok: false, message }
  }
}
