import type { CallToolResult } from "@modelcontextprotocol/server"
import { hostOf } from "@nonete/content"
import { ORPCError } from "@orpc/server"
import { z } from "zod"
import type { AppRouterClient } from "#router"
import { contentInput } from "#v1/content/input"
import type { OwnRepositoryOutput } from "#v1/content/output"
import { errorResult, textResult } from "#v1/mcp/shared/results"

// The MCP's content tools, served to every user. They go through the
// `v1.content` and `v1.gitCredential` procedures as the caller, like the
// profile page and the reader's sync, so the procedures' own owner and remote
// checks apply. No token travels through them: `add_repository` and
// `update_repository` name a saved credential by its username and refuse a URL
// that carries one.

/** The `v1.content` procedures the content tools call. */
export type ContentClient = Pick<
  AppRouterClient["v1"]["content"],
  | "syncRepository"
  | "listMyRepositories"
  | "createMyRepository"
  | "updateMyRepository"
>

/** The `v1.gitCredential` procedure that names the saved credentials. */
export type CredentialClient = Pick<
  AppRouterClient["v1"]["gitCredential"],
  "list"
>

export type ContentToolScope = {
  content: ContentClient
  credentials: CredentialClient
  origin: string
}

export const syncInput = z.object({
  repository: contentInput.syncRepository.shape.slug,
})

// The tool adds external repositories only: it takes the create fields but
// a required URL instead of `hosted`.
const createFields = contentInput.createMyRepository.shape

export const addRepositoryInput = z.object({
  slug: createFields.slug,
  name: createFields.name,
  url: createFields.url
    .unwrap()
    .describe(
      "HTTPS URL of the git repository, without credentials (https://host/owner/repo.git); a private one clones with a saved credential"
    ),
  credential: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe(
      "Username of one of the user's saved git credentials for the URL's host, as my_repositories lists them; omit it for a public repository"
    ),
  ref: createFields.ref,
  path: createFields.path,
})

const updateFields = contentInput.updateMyRepository.shape

export const updateRepositoryInput = z.object({
  repository: updateFields.slug.describe(
    "Slug of one of the user's own repositories, as my_repositories lists it; it never changes"
  ),
  name: updateFields.name.describe("New display name"),
  url: updateFields.url.describe(
    "New HTTPS URL of the git repository, without credentials (https://host/owner/repo.git)"
  ),
  credential: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe(
      "Username of one of the user's saved git credentials for the URL's host, as my_repositories lists them; null removes the current one"
    ),
  ref: updateFields.ref.describe("New branch, tag or commit to check out"),
  path: updateFields.path.describe(
    "New folder of the git repository where the content lives, with / separators; empty for the root"
  ),
})

const listedCredential = z.object({
  host: z.string(),
  username: z.string(),
})

/** What `my_repositories` returns as structured content. */
export const myRepositoriesOutput = z.object({
  repositories: z.array(
    z.object({
      slug: z.string(),
      name: z.string(),
      url: z.string(),
      ref: z.string(),
      path: z.string(),
      credential: listedCredential.nullable(),
      lastSyncedAt: z.string().nullable(),
      lastCommit: z.string().nullable(),
      lastSyncError: z.string().nullable(),
      address: z.string(),
    })
  ),
  credentialsEnabled: z.boolean(),
  credentials: z.array(listedCredential.extend({ unreadable: z.boolean() })),
})

type SavedCredential = Awaited<
  ReturnType<CredentialClient["list"]>
>["credentials"][number]

type MyRepository = z.infer<typeof myRepositoriesOutput>["repositories"][number]

function profileUrl(origin: string): string {
  return `${origin}/me/repositories`
}

const CREDENTIALS_OFF =
  "This server can't store git credentials, so only public repositories can be added."

/** `sync`: fetch one repository now and check out its ref. */
export async function syncTool({
  content,
  origin,
  input,
}: Pick<ContentToolScope, "content" | "origin"> & {
  input: z.infer<typeof syncInput>
}): Promise<CallToolResult> {
  try {
    const synced = await content.syncRepository({ slug: input.repository })
    const lines = [
      `Synced ${synced.name} (${synced.slug}) at ${synced.ref}.`,
      `- Commit: ${synced.lastCommit}`,
      `- Synced at: ${synced.lastSyncedAt}`,
      `- Read it at ${origin}/${synced.slug}`,
    ]
    return textResult(lines.join("\n"))
  } catch (error) {
    if (!(error instanceof ORPCError)) throw error
    if (error.code === "NOT_FOUND") {
      return errorResult(
        `No repository "${input.repository}". Call repositories to list the valid slugs.`
      )
    }
    if (error.code === "BAD_GATEWAY") {
      return errorResult(
        `Syncing "${input.repository}" failed: ${error.message}`
      )
    }
    throw error
  }
}

function folderText(path: string): string {
  if (path === "") return "the root"
  return path
}

function credentialText(
  credential: z.infer<typeof listedCredential> | null
): string {
  if (credential === null) return "none"
  return `${credential.host} / ${credential.username}`
}

function syncText(repository: MyRepository): string {
  if (repository.lastSyncError !== null)
    return `failed: ${repository.lastSyncError}`
  if (repository.lastSyncedAt === null) return "not synced yet"
  if (repository.lastCommit === null) return repository.lastSyncedAt
  return `${repository.lastSyncedAt}, commit ${repository.lastCommit}`
}

function repositoryBlock(repository: MyRepository): string[] {
  return [
    `## ${repository.name} (${repository.slug})`,
    "",
    `- URL: ${repository.url}`,
    `- Ref: ${repository.ref}`,
    `- Folder: ${folderText(repository.path)}`,
    `- Credential: ${credentialText(repository.credential)}`,
    `- Last sync: ${syncText(repository)}`,
    `- Read it at ${repository.address}`,
  ]
}

function credentialLine(credential: SavedCredential): string {
  const line = `- ${credential.host} / ${credential.username}`
  if (!credential.unreadable) return line
  return `${line} (unusable: its token can't be decrypted; its owner must save it again)`
}

function credentialsBlock(
  enabled: boolean,
  credentials: SavedCredential[],
  origin: string
): string[] {
  if (!enabled) return [CREDENTIALS_OFF]
  const save = `New credentials are saved at ${profileUrl(origin)}.`
  if (credentials.length === 0)
    return ["You have no saved git credentials.", save]
  return [
    "## Saved git credentials",
    "",
    "Pass the username as credential to add_repository for a URL on that host.",
    "",
    ...credentials.map(credentialLine),
    "",
    save,
  ]
}

function myRepository(
  repository: OwnRepositoryOutput,
  credentials: SavedCredential[],
  origin: string
): MyRepository {
  const credential = credentials.find(
    (saved) => saved.id === repository.credentialId
  )
  return {
    slug: repository.slug,
    name: repository.name,
    url: repository.url,
    ref: repository.ref,
    path: repository.path,
    credential: listedOf(credential),
    lastSyncedAt: repository.lastSyncedAt,
    lastCommit: repository.lastCommit,
    lastSyncError: repository.lastSyncError,
    address: `${origin}/${repository.slug}`,
  }
}

function listedOf(
  credential: SavedCredential | undefined
): z.infer<typeof listedCredential> | null {
  if (credential === undefined) return null
  return { host: credential.host, username: credential.username }
}

/** `my_repositories`: the caller's own repositories and saved credentials. */
export async function myRepositoriesTool({
  content,
  credentials,
  origin,
}: ContentToolScope): Promise<CallToolResult> {
  const [owned, saved] = await Promise.all([
    content.listMyRepositories(),
    credentials.list(),
  ])
  const repositories = owned.map((repository) =>
    myRepository(repository, saved.credentials, origin)
  )
  const structuredContent = {
    repositories,
    credentialsEnabled: saved.enabled,
    credentials: saved.credentials.map((credential) => ({
      host: credential.host,
      username: credential.username,
      unreadable: credential.unreadable,
    })),
  } satisfies z.infer<typeof myRepositoriesOutput>
  const repositoryLines = repositories.flatMap((repository) => [
    ...repositoryBlock(repository),
    "",
  ])
  if (repositories.length === 0) {
    repositoryLines.push(
      "You have no repositories of your own. add_repository adds one.",
      ""
    )
  }
  const text = [
    ...repositoryLines,
    ...credentialsBlock(saved.enabled, saved.credentials, origin),
  ].join("\n")
  return { ...textResult(text), structuredContent }
}

/** Whether `url` carries a username or a password. */
function carriesCredentials(url: string): boolean {
  const parsed = URL.parse(url)
  if (parsed === null) return false
  return parsed.username !== "" || parsed.password !== ""
}

type CredentialChoice =
  | { ok: true; credential: SavedCredential | undefined }
  | { ok: false; message: string }

/** The caller's credential for `url`'s host named `username`, if one is asked. */
async function chooseCredential(
  credentials: CredentialClient,
  url: string,
  username: string | undefined,
  origin: string
): Promise<CredentialChoice> {
  if (username === undefined) return { ok: true, credential: undefined }
  const saved = await credentials.list()
  if (!saved.enabled) return { ok: false, message: CREDENTIALS_OFF }
  const host = hostOf(url)
  const credential = saved.credentials.find(
    (candidate) => candidate.host === host && candidate.username === username
  )
  if (credential === undefined) {
    return {
      ok: false,
      message: `You have no saved git credential for ${host} with the username "${username}". Call my_repositories to list the saved credentials; new ones are saved at ${profileUrl(origin)}.`,
    }
  }
  return { ok: true, credential }
}

const validationData = z.object({
  issues: z.array(
    z.object({
      message: z.string(),
      path: z.array(z.union([z.string(), z.number()])).optional(),
    })
  ),
})

function issueText(issue: z.infer<typeof validationData>["issues"][number]) {
  const path = (issue.path ?? []).join(".")
  if (path === "") return issue.message
  return `${path}: ${issue.message}`
}

/** The validation messages of a `BAD_REQUEST`, or its message. */
function badRequestText(error: ORPCError<string, unknown>): string {
  const parsed = validationData.safeParse(error.data)
  if (!parsed.success) return error.message
  return parsed.data.issues.map(issueText).join("; ")
}

/** The tool error for a refused create, or null to rethrow it. */
function createRefusal(
  error: ORPCError<string, unknown>,
  slug: string
): string | null {
  if (error.code === "CONFLICT")
    return `The slug "${slug}" is in use. Choose another.`
  if (error.code === "BAD_REQUEST")
    return `The repository was not added: ${badRequestText(error)}`
  if (error.code === "NOT_FOUND")
    return "That credential no longer exists. Call my_repositories to list the saved credentials."
  if (error.code === "SERVICE_UNAVAILABLE") return CREDENTIALS_OFF
  return null
}

/** `add_repository`: store one external repository as the caller's. */
export async function addRepositoryTool({
  content,
  credentials,
  origin,
  input,
}: ContentToolScope & {
  input: z.infer<typeof addRepositoryInput>
}): Promise<CallToolResult> {
  if (carriesCredentials(input.url)) {
    return errorResult(
      `The URL can't carry a username or token. Save the token as a git credential at ${profileUrl(origin)}, then pass its username as credential with the URL without credentials.`
    )
  }
  const choice = await chooseCredential(
    credentials,
    input.url,
    input.credential,
    origin
  )
  if (!choice.ok) return errorResult(choice.message)

  try {
    const created = await content.createMyRepository({
      slug: input.slug,
      name: input.name,
      url: input.url,
      ref: input.ref,
      path: input.path,
      credentialId: choice.credential?.id,
    })
    const lines = [
      `Added ${created.name} (${created.slug}) at ${created.ref}.`,
      `- Folder: ${folderText(created.path)}`,
      `- Credential: ${credentialText(listedOf(choice.credential))}`,
      `- Read it at ${origin}/${created.slug}`,
      "",
      `Its first sync has started. Call sync with repository "${created.slug}" to wait for it, or my_repositories to see how it went.`,
    ]
    return textResult(lines.join("\n"))
  } catch (error) {
    if (!(error instanceof ORPCError)) throw error
    const refusal = createRefusal(error, input.slug)
    if (refusal === null) throw error
    return errorResult(refusal)
  }
}

type UpdateInput = z.infer<typeof updateRepositoryInput>

/** Whether `input` asks to change anything. */
function changesSomething(input: UpdateInput): boolean {
  const { repository: _, ...changes } = input
  return Object.values(changes).some((value) => value !== undefined)
}

/** Whether `input` changes where the repository is cloned from. */
function changesSource(input: UpdateInput): boolean {
  const source = [input.url, input.ref, input.credential]
  return source.some((value) => value !== undefined)
}

function notOwnText(slug: string): string {
  return `You have no repository of your own with the slug "${slug}". Call my_repositories to list them.`
}

/** The URL `repository` will have once `input` is applied. */
function nextUrl(repository: OwnRepositoryOutput, input: UpdateInput): string {
  if (input.url === undefined) return repository.url
  return input.url
}

type CredentialChange =
  | { ok: true; credentialId: string | null | undefined }
  | { ok: false; message: string }

/** What `input` does to the repository's credential, as the procedure takes it. */
async function changedCredential(
  credentials: CredentialClient,
  repository: OwnRepositoryOutput,
  input: UpdateInput,
  origin: string
): Promise<CredentialChange> {
  if (input.credential === null) return { ok: true, credentialId: null }
  if (input.credential === undefined) {
    return { ok: true, credentialId: undefined }
  }
  if (repository.hosted) {
    return {
      ok: false,
      message: `"${repository.slug}" is hosted by this site: it has no URL or credential.`,
    }
  }
  const choice = await chooseCredential(
    credentials,
    nextUrl(repository, input),
    input.credential,
    origin
  )
  if (!choice.ok) return choice
  return { ok: true, credentialId: choice.credential?.id }
}

/** The tool error for a refused edit, or null to rethrow it. */
function updateRefusal(
  error: ORPCError<string, unknown>,
  slug: string,
  origin: string
): string | null {
  if (error.code === "BAD_REQUEST")
    return `The repository was not changed: ${badRequestText(error)}`
  if (error.code === "FORBIDDEN")
    return `The repository was not changed: ${error.message}. The user can do it at ${profileUrl(origin)}.`
  if (error.code === "NOT_FOUND") return notOwnText(slug)
  if (error.code === "SERVICE_UNAVAILABLE") return CREDENTIALS_OFF
  return null
}

/** The credential the repository clones with, by host and username. */
async function credentialOf(
  credentials: CredentialClient,
  repository: OwnRepositoryOutput
): Promise<string> {
  if (repository.credentialId === null) return credentialText(null)
  const saved = await credentials.list()
  const credential = saved.credentials.find(
    (candidate) => candidate.id === repository.credentialId
  )
  return credentialText(listedOf(credential))
}

/** `update_repository`: change one of the caller's own repositories. */
export async function updateRepositoryTool({
  content,
  credentials,
  origin,
  input,
}: ContentToolScope & { input: UpdateInput }): Promise<CallToolResult> {
  if (!changesSomething(input)) {
    return errorResult(
      "Nothing to change: pass at least one of name, url, credential, ref or path."
    )
  }
  if (input.url !== undefined && carriesCredentials(input.url)) {
    return errorResult(
      `The URL can't carry a username or token. Save the token as a git credential at ${profileUrl(origin)}, then pass its username as credential with the URL without credentials.`
    )
  }
  // The caller's list, not just the procedure's owner check: it leaves out
  // what a key without personal resources doesn't reach.
  const owned = await content.listMyRepositories()
  const current = owned.find((candidate) => candidate.slug === input.repository)
  if (current === undefined) return errorResult(notOwnText(input.repository))
  const change = await changedCredential(credentials, current, input, origin)
  if (!change.ok) return errorResult(change.message)

  try {
    const updated = await content.updateMyRepository({
      slug: input.repository,
      name: input.name,
      url: input.url,
      credentialId: change.credentialId,
      ref: input.ref,
      path: input.path,
    })
    const lines = [
      `Updated ${updated.name} (${updated.slug}).`,
      `- URL: ${updated.url}`,
      `- Ref: ${updated.ref}`,
      `- Folder: ${folderText(updated.path)}`,
      `- Credential: ${await credentialOf(credentials, updated)}`,
      `- Read it at ${origin}/${updated.slug}`,
    ]
    if (changesSource(input)) {
      lines.push(
        "",
        `A sync from the new source has started. Call sync with repository "${updated.slug}" to wait for it and see whether it works.`
      )
    }
    return textResult(lines.join("\n"))
  } catch (error) {
    if (!(error instanceof ORPCError)) throw error
    const refusal = updateRefusal(error, input.repository, origin)
    if (refusal === null) throw error
    return errorResult(refusal)
  }
}
