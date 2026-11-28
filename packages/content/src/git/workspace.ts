import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { contentFileAccess } from "#contract/content-files"
import { BINARY_SNIFF_BYTES, MAX_FILE_BYTES } from "#git/browse"
import { spawnGit, spawnGitBytes } from "#git/run"
import { listRemoteBranches } from "#git/source"
import { redactCredentials } from "#git/urls"

// A throwaway checkout of one branch to read a content folder from and to
// commit to it: cloned for one operation and removed after it, never the
// clone the site is served from. git runs isolated from the machine's
// configuration, with hooks off and symbolic links checked out as plain
// files, so nothing in the repository runs or leads outside the checkout.
// Files are read from git's objects, exactly as the branch holds them.

const TIMEOUT_MS = 60_000

/** Files listed in one content folder; the rest are left out. */
export const MAX_LISTED_FILES = 2000

const SYMLINK_MODE = "120000"

const FLAGS = [
  "-c",
  "core.hooksPath=/dev/null",
  "-c",
  "core.symlinks=false",
  "-c",
  "core.autocrlf=false",
  "-c",
  "commit.gpgsign=false",
]

export type WorkspaceRemote = {
  /** The git source: a URL, credentials included, or a bare folder. */
  url: string
  branch: string
  /** Allow only the https transport, for a remote a user typed. */
  httpsOnly?: boolean | undefined
  timeoutMs?: number | undefined
}

export type SourceFile = { path: string; size: number }

export type SourceListing = { files: SourceFile[]; truncated: boolean }

export type SourceText =
  | { path: string; kind: "text"; content: string }
  | { path: string; kind: "binary" | "too-large" | "missing"; content: null }

export type ContentChange =
  | { action: "write"; path: string; content: string }
  | { action: "replace"; path: string; old: string; new: string }
  | { action: "delete"; path: string }

/** Why a change can't be applied. */
export type ChangeProblem =
  | "not-writable"
  | "not-a-file"
  | "missing"
  | "binary"
  | "too-large"
  | "text-not-found"
  | "text-repeated"

export type ApplyResult =
  | { ok: true }
  | { ok: false; path: string; problem: ChangeProblem }

export type CommitAuthor = { name: string; email: string }

export type CommitResult =
  | { ok: true; commit: string }
  | { ok: false; reason: "unchanged" | "empty-message" }

export type PushResult =
  | { ok: true }
  | { ok: false; reason: "moved" }
  | { ok: false; reason: "failed"; error: string }

export type Workspace = {
  /** The checkout's folder. */
  root: string
  /** The branch's commit; `null` when the repository has no commits yet. */
  head: string | null
  /**
   * Whether `contentPath` is a folder of the checkout, or could be created:
   * no file or symbolic link is in its way.
   */
  holdsFolder: (contentPath: string) => boolean
  /** The content files under `contentPath` ("" is the repository's root). */
  list: (contentPath: string) => SourceListing
  /** The text of content files, by their path from the content root. */
  read: (contentPath: string, paths: string[]) => Promise<SourceText[]>
  /** Applies every change to the checkout, or none. */
  apply: (contentPath: string, changes: ContentChange[]) => Promise<ApplyResult>
  /** Commits what `apply` changed, as `author`. */
  commit: (message: string, author: CommitAuthor) => Promise<CommitResult>
  /** Pushes the commit to the branch, never forcing it. */
  push: () => Promise<PushResult>
  remove: () => Promise<void>
}

export type OpenResult =
  | { ok: true; workspace: Workspace }
  | { ok: false; reason: "not-a-branch" }
  | { ok: false; reason: "failed"; error: string }

type TreeEntry = { mode: string; type: string; size: number }

type Tree = ReadonlyMap<string, TreeEntry>

/** Characters that would end a git identity or start a new line. */
const IDENTITY_BREAKERS = /[\p{Cc}<>]+/gu

const TRAILER = /^\s*edited-by\s*:/i

function identityPart(value: string): string {
  return value.replace(IDENTITY_BREAKERS, " ").trim()
}

/** The author git records: a name that is never empty. */
export function commitIdentity(author: CommitAuthor): CommitAuthor {
  const email = identityPart(author.email)
  const name = identityPart(author.name)
  if (name === "") return { name: email, email }
  return { name, email }
}

/**
 * `message` ending with the `Edited-by:` trailer of `author`, without any
 * the sender wrote; `undefined` when nothing else is left of it.
 */
export function attributedMessage(
  message: string,
  author: CommitAuthor
): string | undefined {
  const body = message
    .split(/\r\n|\r|\n/)
    .filter((line) => !TRAILER.test(line))
    .join("\n")
    .trim()
  if (body === "") return undefined
  const { name, email } = commitIdentity(author)
  return `${body}\n\nEdited-by: ${name} <${email}>`
}

function gitEnv(httpsOnly: boolean | undefined) {
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_TERMINAL_PROMPT: "0",
    GIT_LITERAL_PATHSPECS: "1",
    // Git's messages are read to tell a moved branch from other failures.
    LC_ALL: "C",
  }
  if (httpsOnly === true) return { ...env, GIT_ALLOW_PROTOCOL: "https" }
  return env
}

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}

/**
 * A checkout of `remote.branch` in a new temporary folder. A repository
 * without branches opens empty, on that branch.
 */
export async function openWorkspace(
  remote: WorkspaceRemote
): Promise<OpenResult> {
  const { url, branch, httpsOnly, timeoutMs = TIMEOUT_MS } = remote
  const listed = await listRemoteBranches(url, timeoutMs, httpsOnly)
  if (!listed.ok) return { ok: false, reason: "failed", error: listed.error }
  const empty = listed.branches.length === 0
  if (!empty && !listed.branches.includes(branch)) {
    return { ok: false, reason: "not-a-branch" }
  }
  const base = await mkdtemp(path.join(tmpdir(), "content-edit-"))
  const discard = () => rm(base, { recursive: true, force: true })
  const root = path.join(base, "checkout")
  try {
    await checkOut(remote, root, base, empty)
    const workspace = await workspaceAt(remote, root, empty, discard)
    return { ok: true, workspace }
  } catch (error) {
    await discard()
    return {
      ok: false,
      reason: "failed",
      error: redactCredentials(messageOf(error), url),
    }
  }
}

async function checkOut(
  remote: WorkspaceRemote,
  root: string,
  base: string,
  empty: boolean
) {
  const { url, branch, httpsOnly, timeoutMs = TIMEOUT_MS } = remote
  const options = { cwd: base, env: gitEnv(httpsOnly), timeoutMs }
  if (empty) {
    await spawnGit(
      [...FLAGS, "init", "--quiet", `--initial-branch=${branch}`, root],
      options
    )
    await spawnGit(["-C", root, "remote", "add", "origin", url], options)
    return
  }
  await spawnGit(
    [
      ...FLAGS,
      "clone",
      "--quiet",
      "--depth=1",
      "--single-branch",
      "--no-tags",
      `--branch=${branch}`,
      "--",
      url,
      root,
    ],
    options
  )
}

async function workspaceAt(
  remote: WorkspaceRemote,
  root: string,
  empty: boolean,
  discard: () => Promise<void>
): Promise<Workspace> {
  const { url, branch, httpsOnly, timeoutMs = TIMEOUT_MS } = remote
  // GIT_DIR and GIT_WORK_TREE pin git to the checkout.
  const env = {
    ...gitEnv(httpsOnly),
    GIT_DIR: path.join(root, ".git"),
    GIT_WORK_TREE: root,
  }
  const options = { cwd: root, env, timeoutMs }
  const git = (args: string[]) => spawnGit([...FLAGS, ...args], options)

  const head = empty ? null : (await git(["rev-parse", "HEAD"])).trim()
  const tree = await treeOf(git, head)

  function blob(file: string): Promise<Uint8Array> {
    return spawnGitBytes(["cat-file", "blob", `${head}:${file}`], options)
  }

  async function textOf(
    file: string,
    entry: TreeEntry
  ): Promise<
    | { kind: "text"; content: string }
    | { kind: "binary" | "too-large"; content: null }
  > {
    if (entry.size > MAX_FILE_BYTES) return { kind: "too-large", content: null }
    const text = decodeText(await blob(file))
    if (text === undefined) return { kind: "binary", content: null }
    return { kind: "text", content: text }
  }

  return {
    root,
    head,

    holdsFolder(contentPath) {
      const segments = contentPath.split("/")
      return segments.every((_segment, index) => {
        const entry = tree.get(segments.slice(0, index + 1).join("/"))
        return entry === undefined || entry.type === "tree"
      })
    },

    list(contentPath) {
      const prefix = prefixOf(contentPath)
      const files: SourceFile[] = []
      for (const [file, entry] of tree) {
        if (!file.startsWith(prefix) || !isRegularFile(entry)) continue
        const relative = file.slice(prefix.length)
        if (contentFileAccess(relative) === "none") continue
        files.push({ path: relative, size: entry.size })
      }
      files.sort((a, b) => a.path.localeCompare(b.path))
      return {
        files: files.slice(0, MAX_LISTED_FILES),
        truncated: files.length > MAX_LISTED_FILES,
      }
    },

    async read(contentPath, paths) {
      const prefix = prefixOf(contentPath)
      const read: SourceText[] = []
      for (const relative of paths) {
        const file = `${prefix}${relative}`
        const entry = tree.get(file)
        const readable = contentFileAccess(relative) !== "none"
        if (!readable || entry === undefined || !isRegularFile(entry)) {
          read.push({ path: relative, kind: "missing", content: null })
          continue
        }
        read.push({ path: relative, ...(await textOf(file, entry)) })
      }
      return read
    },

    async apply(contentPath, changes) {
      const prefix = prefixOf(contentPath)
      // The files as the changes leave them: `null` for a deleted one.
      const pending = new Map<string, string | null>()

      async function currentText(
        file: string
      ): Promise<{ text: string } | { problem: ChangeProblem }> {
        const changed = pending.get(file)
        if (changed === null) return { problem: "missing" }
        if (changed !== undefined) return { text: changed }
        const entry = tree.get(file)
        if (entry === undefined) return { problem: "missing" }
        const current = await textOf(file, entry)
        if (current.kind !== "text") return { problem: current.kind }
        return { text: current.content }
      }

      async function changed(
        file: string,
        change: ContentChange
      ): Promise<{ text: string | null } | { problem: ChangeProblem }> {
        if (change.action === "write") return { text: change.content }
        if (change.action === "delete") {
          if (!exists(file)) return { problem: "missing" }
          return { text: null }
        }
        const current = await currentText(file)
        if ("problem" in current) return current
        return replaced(current.text, change.old, change.new)
      }

      function exists(file: string): boolean {
        const change = pending.get(file)
        if (change !== undefined) return change !== null
        return tree.has(file)
      }

      for (const change of changes) {
        const failed = (problem: ChangeProblem): ApplyResult => ({
          ok: false,
          path: change.path,
          problem,
        })
        if (contentFileAccess(change.path) !== "write")
          return failed("not-writable")
        const file = `${prefix}${change.path}`
        if (!isFilePlace(tree, pending, file)) return failed("not-a-file")
        const result = await changed(file, change)
        if ("problem" in result) return failed(result.problem)
        if (result.text !== null) {
          const problem = textProblem(result.text)
          if (problem !== undefined) return failed(problem)
        }
        pending.set(file, result.text)
      }

      for (const [file, text] of pending) {
        const target = path.join(root, file)
        if (text === null) {
          await rm(target, { force: true })
          continue
        }
        await mkdir(path.dirname(target), { recursive: true })
        await writeFile(target, text)
      }
      // A file written and then deleted by the same changes was never there.
      const staged = [...pending]
        .filter(([file, text]) => text !== null || tree.has(file))
        .map(([file]) => file)
      if (staged.length > 0) await git(["add", "-A", "-f", "--", ...staged])
      return { ok: true }
    },

    async commit(message, author) {
      const text = attributedMessage(message, author)
      if (text === undefined) return { ok: false, reason: "empty-message" }
      const staged = await git(["diff", "--cached", "--name-only"])
      if (staged.trim() === "") return { ok: false, reason: "unchanged" }
      const { name, email } = commitIdentity(author)
      await spawnGit(
        [
          ...FLAGS,
          "commit",
          "--quiet",
          "--no-verify",
          "--cleanup=whitespace",
          "-m",
          text,
        ],
        {
          ...options,
          env: {
            ...env,
            GIT_AUTHOR_NAME: name,
            GIT_AUTHOR_EMAIL: email,
            GIT_COMMITTER_NAME: name,
            GIT_COMMITTER_EMAIL: email,
          },
        }
      )
      return { ok: true, commit: (await git(["rev-parse", "HEAD"])).trim() }
    },

    async push() {
      try {
        await git(["push", "--quiet", "origin", `HEAD:refs/heads/${branch}`])
        return { ok: true }
      } catch (error) {
        const message = messageOf(error)
        // Someone else's commit got there first.
        if (/\[rejected\]|non-fast-forward|fetch first/.test(message)) {
          return { ok: false, reason: "moved" }
        }
        return {
          ok: false,
          reason: "failed",
          error: redactCredentials(message, url),
        }
      }
    },

    remove: discard,
  }
}

/** Every entry of the commit `head`, folders included, by path. */
async function treeOf(
  git: (args: string[]) => Promise<string>,
  head: string | null
): Promise<Tree> {
  const tree = new Map<string, TreeEntry>()
  if (head === null) return tree
  const output = await git(["ls-tree", "-r", "-t", "-z", "--long", head])
  for (const record of output.split("\0")) {
    const tab = record.indexOf("\t")
    if (tab === -1) continue
    const [mode, type, , size] = record.slice(0, tab).split(/ +/)
    if (mode === undefined || type === undefined) continue
    tree.set(record.slice(tab + 1), { mode, type, size: Number(size) })
  }
  return tree
}

/** The pathspec prefix of a content path: `docs/` for `docs`, none for "". */
function prefixOf(contentPath: string): string {
  if (contentPath === "") return ""
  return `${contentPath}/`
}

/** Neither a folder, a submodule nor a symbolic link. */
function isRegularFile(entry: TreeEntry): boolean {
  return entry.type === "blob" && entry.mode !== SYMLINK_MODE
}

/**
 * Whether a regular file can be at `file`: every folder above it is a folder
 * (or new), and nothing else is there already.
 */
function isFilePlace(
  tree: Tree,
  pending: ReadonlyMap<string, string | null>,
  file: string
): boolean {
  const segments = file.split("/")
  for (let end = 1; end < segments.length; end++) {
    const folder = segments.slice(0, end).join("/")
    const entry = tree.get(folder)
    if (entry !== undefined && entry.type !== "tree") return false
    if (pending.has(folder)) return false
  }
  for (const other of pending.keys()) {
    if (other.startsWith(`${file}/`)) return false
  }
  const entry = tree.get(file)
  return entry === undefined || isRegularFile(entry)
}

const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

/** The UTF-8 text of `bytes`, `undefined` for a binary file. */
function decodeText(bytes: Uint8Array): string | undefined {
  if (bytes.subarray(0, BINARY_SNIFF_BYTES).includes(0)) return undefined
  try {
    return decoder.decode(bytes)
  } catch {
    return undefined
  }
}

function textProblem(text: string): ChangeProblem | undefined {
  if (text.includes("\0")) return "binary"
  if (Buffer.byteLength(text) > MAX_FILE_BYTES) return "too-large"
  return undefined
}

/** `text` with its only `old` replaced by `next`. */
function replaced(
  text: string,
  old: string,
  next: string
): { text: string } | { problem: ChangeProblem } {
  const at = text.indexOf(old)
  if (old === "" || at === -1) return { problem: "text-not-found" }
  if (text.indexOf(old, at + 1) !== -1) return { problem: "text-repeated" }
  return { text: `${text.slice(0, at)}${next}${text.slice(at + old.length)}` }
}
