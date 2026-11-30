import type { CallToolResult } from "@modelcontextprotocol/server"
import { z } from "zod"
import {
  defaultSshClient,
  type SshClient,
  type SshRunResult,
} from "#lib/ssh/client"
import type { AppRouterClient } from "#router"
import { errorResult, textResult } from "#v1/mcp/shared/results"
import {
  type NoticeAboutScope,
  resourceNoticesSuffix,
} from "#v1/mcp/tools/notices"
import {
  createSshGroupExecutor,
  type SshGroupExecutor,
} from "#v1/ssh-group/mcp/executor"
import { hostKeyFingerprint, name as serverName } from "#v1/ssh-server/input"
import type { SshCaller, SshCommandInput } from "#v1/ssh-server/mcp/command"
import {
  createSshServerExecutor,
  type SshServerExecutor,
} from "#v1/ssh-server/mcp/executor"

// The MCP's SSH tools. `ssh_servers` and `ssh_credentials` read through the
// `v1.sshServer`, `v1.sshGroup` and `v1.sshCredential` lists as the caller,
// like every other tool. The writes and `ssh` run the executors bound to
// the caller (`v1/ssh-server/mcp/executor.ts`, `v1/ssh-group/mcp/executor.ts`):
// their procedures need a browser session, and an agent may save servers
// and groups but never credentials or shares.

/** The SSH tools' writes and `ssh`, bound to one caller. */
export type SshExecutor = SshServerExecutor & SshGroupExecutor

/** The server and group executors of `caller`, as the SSH tools take them. */
export function createSshExecutor(
  caller: SshCaller,
  client: SshClient = defaultSshClient
): SshExecutor {
  return {
    ...createSshServerExecutor(caller, client),
    ...createSshGroupExecutor(caller.userId),
  }
}

/** What the SSH tools get: the caller's lists and their bound executor. */
export type SshAccess = {
  servers: AppRouterClient["v1"]["sshServer"]["list"]
  groups: AppRouterClient["v1"]["sshGroup"]["list"]
  credentials: AppRouterClient["v1"]["sshCredential"]["list"]
  executor: SshExecutor
}

export type SshToolScope = { ssh: SshAccess; origin: string }

type ServersList = Awaited<ReturnType<SshAccess["servers"]>>
type OwnServer = ServersList["servers"][number]
type SharedServer = ServersList["shared"][number]
type GroupsList = Awaited<ReturnType<SshAccess["groups"]>>
type Group = GroupsList["groups"][number]
type CredentialsList = Awaited<ReturnType<SshAccess["credentials"]>>

const MAX_COMMAND_LENGTH = 16384
const MAX_STDIN_LENGTH = 1024 * 1024

export const sshInput = z.object({
  server: z
    .string()
    .min(1)
    .describe(
      "The server: one of yours by name, or <organization>/<group>/<server> for one shared with you, as ssh_servers lists them"
    ),
  command: z
    .string()
    .min(1)
    .max(MAX_COMMAND_LENGTH)
    .describe(
      "One command line, run by the remote user's shell without a terminal"
    ),
  stdin: z
    .string()
    .max(MAX_STDIN_LENGTH)
    .optional()
    .describe("Written to the command's standard input, which is then closed"),
  timeoutSeconds: z
    .number()
    .int()
    .min(1)
    .max(600)
    .optional()
    .describe("How long the command may run, 60 s unless set, at most 600"),
})

export const sshSaveServerInput = z.object({
  name: serverName,
  description: z
    .string()
    .max(500)
    .optional()
    .describe(
      "What the machine is for; on update, omit to keep it and send an empty string to remove it"
    ),
  host: z
    .string()
    .min(1)
    .max(253)
    .optional()
    .describe(
      "Host name or IP, no user, port or path; required to create, omit to keep"
    ),
  port: z
    .number()
    .int()
    .min(1)
    .max(65535)
    .optional()
    .describe("SSH port, 22 on create unless set; omit to keep"),
  credential: z
    .string()
    .min(1)
    .optional()
    .describe(
      "The credential it logs in with, as ssh_credentials lists it (<name> or <organization>/<name>); required to create, omit to keep"
    ),
  hostKey: hostKeyFingerprint
    .optional()
    .describe(
      "The host key fingerprint (SHA256:...) to trust; omit to trust the key the server presents now, read when the server is created or its host or port change"
    ),
})

export const sshNameInput = z.object({
  name: z.string().min(1).describe("The name of one of your own"),
})

export const sshSaveGroupInput = z.object({
  name: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-]*$/)
    .describe("The group's name: lowercase letters, digits and dashes"),
  description: z
    .string()
    .max(500)
    .optional()
    .describe(
      "What the group holds; on update, omit to keep it and send an empty string to remove it"
    ),
  servers: z
    .array(z.string().min(1))
    .max(200)
    .optional()
    .describe(
      "Every server of yours in it, by name, replacing the current ones; empty on create, kept on update unless set"
    ),
})

const statusText = {
  usable: "usable",
  "no-credential": "unusable: it has no credential",
  "credential-unavailable":
    "unusable: its credential is no longer shared with its owner",
  "credential-unreadable":
    "unusable: its credential can't be decrypted; its owner has to save it again",
} as const

/** What `ssh_servers` returns as structured content. */
export const sshServersOutput = z.object({
  servers: z.array(
    z.object({
      address: z.string(),
      description: z.string().nullable(),
      host: z.string(),
      port: z.number(),
      hostKeyFingerprint: z.string(),
      username: z.string().nullable(),
      status: z.string(),
      credential: z
        .string()
        .optional()
        .describe("For one of yours: its credential's reference"),
      groups: z
        .array(z.string())
        .optional()
        .describe("For one of yours: your groups it is in"),
      organization: z.string().optional(),
      group: z.string().optional(),
      ownerName: z.string().optional(),
    })
  ),
  groups: z.array(
    z.object({
      name: z.string(),
      description: z.string().nullable(),
      servers: z.array(z.string()),
      organizations: z.array(z.string()),
    })
  ),
})

/** What `ssh_credentials` returns as structured content. */
export const sshCredentialsOutput = z.object({
  credentials: z.array(
    z.object({
      reference: z.string(),
      description: z.string().nullable(),
      username: z.string(),
      kind: z.string(),
      unreadable: z.boolean(),
      ownerName: z.string().optional(),
    })
  ),
})

/** `items` joined with commas, or `none` when there are none. */
function listOrNone(items: string[], none: string): string {
  if (items.length === 0) return none
  return items.join(", ")
}

function usernameOf(server: OwnServer): string | null {
  if (server.credential === null) return null
  return server.credential.username
}

function ownStructured(server: OwnServer) {
  return {
    address: server.name,
    description: server.description,
    host: server.host,
    port: server.port,
    hostKeyFingerprint: server.hostKeyFingerprint,
    username: usernameOf(server),
    status: server.status,
    credential: server.credential?.reference,
    groups: server.groups.map((group) => group.name),
  }
}

function sharedStructured(server: SharedServer) {
  return {
    address: server.address,
    description: server.description,
    host: server.host,
    port: server.port,
    hostKeyFingerprint: server.hostKeyFingerprint,
    username: server.username,
    status: server.status,
    organization: server.organization.slug,
    group: server.group.name,
    ownerName: server.ownerName,
  }
}

function groupStructured(group: Group) {
  return {
    name: group.name,
    description: group.description,
    servers: group.servers.map((server) => server.name),
    organizations: group.organizations.map((each) => each.slug),
  }
}

function serverLines(
  server: ReturnType<typeof ownStructured | typeof sharedStructured>,
  extra: string[]
): string[] {
  const lines = [`## ${server.address}`, ""]
  if (server.description !== null) lines.push(server.description, "")
  lines.push(`- Host: ${server.host}:${server.port}`)
  if (server.username !== null) lines.push(`- Logs in as: ${server.username}`)
  lines.push(
    `- Host key: ${server.hostKeyFingerprint}`,
    `- Status: ${statusText[server.status]}`,
    ...extra
  )
  return lines
}

function ownExtra(server: OwnServer): string[] {
  const extra: string[] = []
  if (server.credential !== null) {
    extra.push(`- Credential: ${server.credential.reference}`)
  }
  if (server.groups.length > 0) {
    extra.push(
      `- In your groups: ${server.groups.map((group) => group.name).join(", ")}`
    )
  }
  return extra
}

function sharedExtra(server: SharedServer): string[] {
  return [
    `- Shared with you by ${server.ownerName} through the group ${server.group.name} and the organization ${server.organization.name} (${server.organization.slug})`,
  ]
}

function groupLines(group: Group): string[] {
  const servers = group.servers.map((server) => server.name)
  const shared = group.organizations.map((each) => each.slug)
  const lines = [`## Group ${group.name}`, ""]
  if (group.description !== null) lines.push(group.description, "")
  lines.push(
    `- Servers: ${listOrNone(servers, "none")}`,
    `- Shared with: ${listOrNone(shared, "no organization")}`
  )
  return lines
}

/**
 * `ssh_servers`: the caller's own servers by name, then those of groups
 * shared with them, then the caller's groups; never a credential's secret.
 */
export async function sshServersTool({
  ssh,
  origin,
}: SshToolScope): Promise<CallToolResult> {
  const [{ servers: own, shared }, { groups }] = await Promise.all([
    ssh.servers(),
    ssh.groups(),
  ])
  const structuredContent = {
    servers: [...own.map(ownStructured), ...shared.map(sharedStructured)],
    groups: groups.map(groupStructured),
  }
  if (own.length === 0 && shared.length === 0 && groups.length === 0) {
    return {
      ...textResult(
        `You have no SSH servers. Add one with ssh_save_server (its credential is created on ${origin}/me/ssh), or on ${origin}/me/ssh.`
      ),
      structuredContent,
    }
  }
  const blocks = [
    ...own.map((server) =>
      serverLines(ownStructured(server), ownExtra(server))
    ),
    ...shared.map((server) =>
      serverLines(sharedStructured(server), sharedExtra(server))
    ),
    ...groups.map(groupLines),
  ]
  const text = [
    ...blocks.flatMap((block) => [...block, ""]),
    "Run a command with ssh, passing the server as listed here.",
  ].join("\n")
  return { ...textResult(text), structuredContent }
}

type ListedCredential = {
  reference: string
  description: string | null
  username: string
  kind: string
  unreadable: boolean
  ownerName?: string
}

function credentialLine(each: ListedCredential): string {
  const parts = [`${each.username}, ${kindText(each.kind)}`]
  if (each.ownerName !== undefined) parts.push(`shared by ${each.ownerName}`)
  if (each.unreadable) {
    parts.push("unreadable: its owner has to save it again")
  }
  const line = `- ${each.reference} — ${parts.join(", ")}`
  if (each.description === null) return line
  return `${line}: ${each.description}`
}

function kindText(kind: string): string {
  if (kind === "key") return "private key"
  return "password"
}

/** `ssh_credentials`: the credentials the caller may pick, never a secret. */
export async function sshCredentialsTool({
  ssh,
  origin,
}: SshToolScope): Promise<CallToolResult> {
  const { credentials, shared }: CredentialsList = await ssh.credentials()
  const listed: ListedCredential[] = [
    ...credentials.map((each) => ({
      reference: each.name,
      description: each.description,
      username: each.username,
      kind: each.kind,
      unreadable: each.unreadable,
    })),
    ...shared.map((each) => ({
      reference: each.reference,
      description: each.description,
      username: each.username,
      kind: each.kind,
      unreadable: each.unreadable,
      ownerName: each.ownerName,
    })),
  ]
  const structuredContent = { credentials: listed }
  if (listed.length === 0) {
    return {
      ...textResult(
        `You have no SSH credentials. The user creates them on ${origin}/me/ssh: you can't, so a password or key never passes through you.`
      ),
      structuredContent,
    }
  }
  const lines = listed.map(credentialLine)
  const text = [
    ...lines,
    "",
    "Pass a reference as credential to ssh_save_server. Credentials are created and changed only on the profile page.",
  ].join("\n")
  return { ...textResult(text), structuredContent }
}

function loginText(server: OwnServer): string {
  if (server.credential === null) return "without a usable credential"
  return `logging in with ${server.credential.reference} as ${server.credential.username}`
}

function hostKeyText(server: OwnServer, scanned: boolean): string {
  const key =
    `${server.hostKeyAlgorithm ?? ""} ${server.hostKeyFingerprint}`.trim()
  if (scanned) {
    return `Trusted the key the server presented: ${key}. Tell the user, so they can check it.`
  }
  return `Host key: ${key}.`
}

/** `ssh_save_server`: creates or updates one of the caller's servers. */
export async function sshSaveServerTool({
  ssh,
  origin,
  input,
}: SshToolScope & {
  input: z.infer<typeof sshSaveServerInput>
}): Promise<CallToolResult> {
  const outcome = await ssh.executor.saveServer(input)
  if (!outcome.ok) return errorResult(outcome.message)
  const { server, created, scanned } = outcome.value
  const action = created ? "Created" : "Updated"
  const groups = server.groups.map((group) => group.name)
  const lines = [
    `${action} the server ${server.name} (${server.host}:${server.port}), ${loginText(server)}; status: ${statusText[server.status]}.`,
    hostKeyText(server, scanned),
    `In your groups: ${listOrNone(groups, "none")}. Put it in a group with ssh_save_group; groups are shared with organizations on ${origin}/me/ssh.`,
  ]
  return textResult(lines.join("\n"))
}

/** `ssh_delete_server`: deletes one of the caller's servers. */
export async function sshDeleteServerTool({
  ssh,
  input,
}: SshToolScope & {
  input: z.infer<typeof sshNameInput>
}): Promise<CallToolResult> {
  const outcome = await ssh.executor.deleteServer(input.name)
  if (!outcome.ok) return errorResult(outcome.message)
  return textResult(
    `Deleted the server ${input.name}; it is out of every group, and its usage log stays.`
  )
}

/** `ssh_save_group`: creates or updates one of the caller's groups. */
export async function sshSaveGroupTool({
  ssh,
  origin,
  input,
}: SshToolScope & {
  input: z.infer<typeof sshSaveGroupInput>
}): Promise<CallToolResult> {
  const outcome = await ssh.executor.saveGroup(input)
  if (!outcome.ok) return errorResult(outcome.message)
  const { group, created } = outcome.value
  const servers = group.servers.map((server) => server.name)
  const shared = group.organizations.map((each) => each.slug)
  const action = created ? "Created" : "Updated"
  const lines = [
    `${action} the group ${group.name} with ${listOrNone(servers, "no servers")}.`,
    `Shared with: ${listOrNone(shared, "no organization")}. Groups are shared on ${origin}/me/ssh.`,
  ]
  return textResult(lines.join("\n"))
}

/** `ssh_delete_group`: deletes one of the caller's groups, not its servers. */
export async function sshDeleteGroupTool({
  ssh,
  input,
}: SshToolScope & {
  input: z.infer<typeof sshNameInput>
}): Promise<CallToolResult> {
  const outcome = await ssh.executor.deleteGroup(input.name)
  if (!outcome.ok) return errorResult(outcome.message)
  return textResult(
    `Deleted the group ${input.name} and its shares; its servers stay.`
  )
}

function streamLines(
  label: string,
  text: string,
  truncated: boolean
): string[] {
  if (text === "" && !truncated) return [`[${label}: empty]`]
  const lines = [`[${label}]`, text]
  if (truncated) lines.push(`[${label} cut at 64 KB]`)
  return lines
}

function endLine(result: SshRunResult): string {
  if (result.timedOut) {
    return `Timed out after ${result.durationMs} ms; the connection was closed and this is what it printed until then.`
  }
  if (result.signal !== null) {
    return `Ended by signal ${result.signal} after ${result.durationMs} ms.`
  }
  return `Exit code ${result.exitCode} after ${result.durationMs} ms.`
}

/** `ssh`: one command on one server, its output masked. */
export async function sshTool({
  ssh,
  notice,
  input,
}: SshToolScope &
  NoticeAboutScope & { input: SshCommandInput }): Promise<CallToolResult> {
  const outcome = await ssh.executor.run(input)
  if (!outcome.ok) return errorResult(outcome.message)
  const { result } = outcome
  const lines = [
    endLine(result),
    "",
    ...streamLines("stdout", result.stdout, result.stdoutTruncated),
    "",
    ...streamLines("stderr", result.stderr, result.stderrTruncated),
  ]
  const notices = await resourceNoticesSuffix(notice, {
    kind: "ssh_server",
    name: input.server,
  })
  return textResult(`${lines.join("\n")}${notices}`)
}
