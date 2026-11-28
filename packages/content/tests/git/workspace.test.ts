import { afterEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { MAX_FILE_BYTES } from "#git/browse"
import {
  attributedMessage,
  type ChangeProblem,
  type ContentChange,
  commitIdentity,
  MAX_LISTED_FILES,
  openWorkspace,
  type Workspace,
} from "#git/workspace"
import { git } from "#tests/fixtures/git-remote"

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

const AUTHOR = { name: "Luis Pérez", email: "luis@example.com" }

const FILES = {
  "doc.config.yaml": "name: Acme\n",
  "docs/index.mdx": "uno dos uno\n",
  "docs/red/dns.mdx": "El DNS es 10.0.0.1\n",
  "src/index.ts": "export {}\n",
}

type Remote = { bare: string; url: string; work: string }

async function tempFolder(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "content-workspace-"))
  cleanups.push(() => rm(folder, { recursive: true, force: true }))
  return folder
}

/** A bare repository holding `files` on main; empty without any. */
async function remote(
  files: Record<string, string | Uint8Array> = FILES
): Promise<Remote> {
  const base = await tempFolder()
  const bare = path.join(base, "remote.git")
  const work = path.join(base, "work")
  await git(base, ["init", "--quiet", "--bare", "--initial-branch=main", bare])
  await git(base, ["init", "--quiet", "--initial-branch=main", work])
  await git(work, ["remote", "add", "origin", bare])
  const created = { bare, url: `file://${bare}`, work }
  if (Object.keys(files).length > 0) await push(created, files)
  return created
}

async function push(
  target: Remote,
  files: Record<string, string | Uint8Array>
) {
  for (const [file, content] of Object.entries(files)) {
    const destination = path.join(target.work, file)
    await mkdir(path.dirname(destination), { recursive: true })
    await writeFile(destination, content)
  }
  await git(target.work, ["add", "--all"])
  await git(target.work, ["commit", "--quiet", "-m", "content"])
  await git(target.work, ["push", "--quiet", "origin", "main"])
}

async function open(url: string, branch = "main"): Promise<Workspace> {
  const result = await openWorkspace({ url, branch })
  if (!result.ok) throw new Error(JSON.stringify(result))
  cleanups.push(result.workspace.remove)
  return result.workspace
}

async function headOf(target: Remote): Promise<string> {
  return (await git(target.bare, ["rev-parse", "main"])).trim()
}

async function shown(target: Remote, file: string): Promise<string> {
  return await git(target.bare, ["show", `main:${file}`])
}

async function publish(
  workspace: Workspace,
  changes: ContentChange[],
  contentPath = ""
) {
  const applied = await workspace.apply(contentPath, changes)
  if (!applied.ok) throw new Error(JSON.stringify(applied))
  const committed = await workspace.commit("docs: cambio", AUTHOR)
  if (!committed.ok) throw new Error(JSON.stringify(committed))
  return await workspace.push()
}

describe("opening a branch", () => {
  test("checks out the branch's head and removes it afterwards", async () => {
    const target = await remote()

    const workspace = await open(target.url)

    expect(workspace.head).toBe(await headOf(target))
    expect(existsSync(workspace.root)).toBe(true)
    await workspace.remove()
    expect(existsSync(workspace.root)).toBe(false)
  })

  test("a bare folder on disk is a source too", async () => {
    const target = await remote()

    const workspace = await open(target.bare)

    expect(workspace.head).toBe(await headOf(target))
  })

  test("a tag is not a branch", async () => {
    const target = await remote()
    await git(target.work, ["tag", "v1"])
    await git(target.work, ["push", "--quiet", "origin", "v1"])

    expect(await openWorkspace({ url: target.url, branch: "v1" })).toEqual({
      ok: false,
      reason: "not-a-branch",
    })
  })

  test("a repository without commits opens empty and takes the first one", async () => {
    const target = await remote({})

    const workspace = await open(target.url)

    expect(workspace.head).toBeNull()
    expect(workspace.list("")).toEqual({ files: [], truncated: false })
    const pushed = await publish(workspace, [
      { action: "write", path: "doc.config.yaml", content: "name: Nuevo\n" },
    ])
    expect(pushed).toEqual({ ok: true })
    expect(await shown(target, "doc.config.yaml")).toBe("name: Nuevo\n")
  })

  test("a remote that can't be read fails without its credentials", async () => {
    const result = await openWorkspace({
      url: "https://ana:s3creto@127.0.0.1:1/x.git",
      branch: "main",
    })

    expect(result).toMatchObject({ ok: false, reason: "failed" })
    expect(JSON.stringify(result)).not.toContain("s3creto")
  })

  test("only https is allowed for a user's remote", async () => {
    const target = await remote()

    const result = await openWorkspace({
      url: target.url,
      branch: "main",
      httpsOnly: true,
    })

    expect(result).toMatchObject({ ok: false, reason: "failed" })
  })

  test("hooks of the machine's git templates never run", async () => {
    const target = await remote()
    const template = await tempFolder()
    const hooks = path.join(template, "hooks")
    await mkdir(hooks)
    for (const hook of ["pre-commit", "commit-msg", "pre-push"]) {
      await writeFile(path.join(hooks, hook), "#!/bin/sh\nexit 1\n")
      await chmod(path.join(hooks, hook), 0o755)
    }
    const former = process.env.GIT_TEMPLATE_DIR
    process.env.GIT_TEMPLATE_DIR = template
    cleanups.push(async () => {
      if (former === undefined) delete process.env.GIT_TEMPLATE_DIR
      else process.env.GIT_TEMPLATE_DIR = former
    })

    const workspace = await open(target.url)
    const pushed = await publish(workspace, [
      { action: "write", path: "docs/nueva.mdx", content: "hola\n" },
    ])

    expect(pushed).toEqual({ ok: true })
  })
})

describe("listing and reading", () => {
  test("lists only content files, from the content folder", async () => {
    const target = await remote({
      "sitio/doc.config.yaml": "name: Acme\n",
      "sitio/docs/index.mdx": "hola\n",
      "sitio/notas.txt": "x\n",
      "sitio/docs/.oculto": "x\n",
      "src/index.ts": "export {}\n",
    })

    const workspace = await open(target.url)

    expect(workspace.list("sitio").files).toEqual([
      { path: "doc.config.yaml", size: 11 },
      { path: "docs/index.mdx", size: 5 },
    ])
    expect(workspace.list("").files).toEqual([])
  })

  test("tells a content folder from a file or a link in its place", async () => {
    const target = await remote()
    await symlink(tmpdir(), path.join(target.work, "enlace"))
    await push(target, {})

    const workspace = await open(target.url)

    expect(workspace.holdsFolder("")).toBe(true)
    expect(workspace.holdsFolder("docs/red")).toBe(true)
    expect(workspace.holdsFolder("sitio/nuevo")).toBe(true)
    expect(workspace.holdsFolder("docs/index.mdx")).toBe(false)
    expect(workspace.holdsFolder("enlace/sitio")).toBe(false)
  })

  test("caps the listing and says so", async () => {
    const files: Record<string, string> = {}
    for (let index = 0; index <= MAX_LISTED_FILES; index++) {
      files[`docs/p${index}.mdx`] = "x"
    }
    const target = await remote(files)

    const listing = (await open(target.url)).list("")

    expect(listing.files).toHaveLength(MAX_LISTED_FILES)
    expect(listing.truncated).toBe(true)
  })

  test("reads text as the branch holds it, and names what it can't", async () => {
    const target = await remote({
      "docs/crlf.mdx": "uno\r\ndos\r\n",
      ".gitattributes": "*.mdx text eol=lf\n",
      "docs/logo.png": new Uint8Array([137, 80, 0, 1]),
      "docs/latin1.mdx": new Uint8Array([0x68, 0xf3, 0x6c, 0x61]),
      "docs/grande.mdx": "a".repeat(MAX_FILE_BYTES + 1),
      "src/index.ts": "export {}\n",
    })

    const workspace = await open(target.url)
    const read = await workspace.read("", [
      "docs/crlf.mdx",
      "docs/logo.png",
      "docs/latin1.mdx",
      "docs/grande.mdx",
      "docs/no.mdx",
      "src/index.ts",
    ])

    expect(read.map(({ kind }) => kind)).toEqual([
      "text",
      "binary",
      "binary",
      "too-large",
      "missing",
      "missing",
    ])
    expect(read[0]?.content).toBe(await shown(target, "docs/crlf.mdx"))
  })
})

describe("applying changes", () => {
  test("writes, replaces and deletes in one commit by the author", async () => {
    const target = await remote()
    const before = await headOf(target)

    const pushed = await publish(await open(target.url), [
      { action: "write", path: "docs/red/vpn.mdx", content: "VPN\n" },
      {
        action: "replace",
        path: "docs/red/dns.mdx",
        old: "10.0.0.1",
        new: "10.0.0.2 ($&)",
      },
      { action: "delete", path: "docs/index.mdx" },
    ])

    expect(pushed).toEqual({ ok: true })
    expect(await shown(target, "docs/red/vpn.mdx")).toBe("VPN\n")
    expect(await shown(target, "docs/red/dns.mdx")).toBe(
      "El DNS es 10.0.0.2 ($&)\n"
    )
    const log = await git(target.bare, [
      "log",
      "--format=%an|%ae|%cn|%ce|%P%n%B",
      "-1",
      "main",
    ])
    expect(log).toStartWith(
      `Luis Pérez|luis@example.com|Luis Pérez|luis@example.com|${before}\n`
    )
    expect(log.trimEnd()).toEndWith(
      "docs: cambio\n\nEdited-by: Luis Pérez <luis@example.com>"
    )
    const tree = await git(target.bare, [
      "ls-tree",
      "-r",
      "--name-only",
      "main",
    ])
    expect(tree.split("\n")).not.toContain("docs/index.mdx")
  })

  test("later changes see earlier ones", async () => {
    const target = await remote()

    await publish(await open(target.url), [
      { action: "write", path: "docs/a.mdx", content: "alfa\n" },
      { action: "replace", path: "docs/a.mdx", old: "alfa", new: "beta" },
      { action: "write", path: "docs/b.mdx", content: "x\n" },
      { action: "delete", path: "docs/b.mdx" },
    ])

    expect(await shown(target, "docs/a.mdx")).toBe("beta\n")
  })

  test.each<[string, ContentChange, ChangeProblem]>([
    [
      "code outside the content",
      { action: "write", path: "src/index.ts", content: "x" },
      "not-writable",
    ],
    [
      "agent instructions",
      { action: "write", path: "AGENTS.md", content: "x" },
      "not-writable",
    ],
    [
      "a missing file to delete",
      { action: "delete", path: "docs/no.mdx" },
      "missing",
    ],
    [
      "a missing file to replace in",
      { action: "replace", path: "docs/no.mdx", old: "a", new: "b" },
      "missing",
    ],
    [
      "a text that is not there",
      { action: "replace", path: "docs/index.mdx", old: "tres", new: "b" },
      "text-not-found",
    ],
    [
      "a repeated text",
      { action: "replace", path: "docs/index.mdx", old: "uno", new: "b" },
      "text-repeated",
    ],
    [
      "a folder as a file",
      { action: "write", path: "docs/red", content: "x" },
      "not-a-file",
    ],
    [
      "a file as a folder",
      { action: "write", path: "docs/index.mdx/x.mdx", content: "x" },
      "not-a-file",
    ],
    [
      "too much text",
      {
        action: "write",
        path: "docs/g.mdx",
        content: "a".repeat(MAX_FILE_BYTES + 1),
      },
      "too-large",
    ],
    [
      "binary content",
      { action: "write", path: "docs/b.mdx", content: "a\u0000" },
      "binary",
    ],
  ])("refuses %s and changes nothing", async (_name, bad, problem) => {
    const target = await remote()
    const workspace = await open(target.url)

    const applied = await workspace.apply("", [
      { action: "write", path: "docs/buena.mdx", content: "ok\n" },
      bad,
    ])

    expect(applied).toEqual({ ok: false, path: bad.path, problem })
    expect(existsSync(path.join(workspace.root, "docs/buena.mdx"))).toBe(false)
    expect(await workspace.commit("docs: x", AUTHOR)).toEqual({
      ok: false,
      reason: "unchanged",
    })
  })

  test("never writes through a symbolic link", async () => {
    const outside = await tempFolder()
    await writeFile(path.join(outside, "dns.mdx"), "intacto\n")
    const target = await remote()
    await symlink(outside, path.join(target.work, "docs/fuera"))
    await symlink(
      path.join(outside, "dns.mdx"),
      path.join(target.work, "docs/enlace.mdx")
    )
    await push(target, {})
    const workspace = await open(target.url)

    for (const file of ["docs/fuera/dns.mdx", "docs/enlace.mdx"]) {
      expect(
        await workspace.apply("", [
          { action: "write", path: file, content: "roto\n" },
        ])
      ).toEqual({ ok: false, path: file, problem: "not-a-file" })
    }
    expect(await readFile(path.join(outside, "dns.mdx"), "utf8")).toBe(
      "intacto\n"
    )
    expect(workspace.list("").files.map(({ path }) => path)).not.toContain(
      "docs/enlace.mdx"
    )
  })

  test("a call that changes nothing commits nothing", async () => {
    const target = await remote()
    const workspace = await open(target.url)

    await workspace.apply("", [
      {
        action: "write",
        path: "docs/index.mdx",
        content: FILES["docs/index.mdx"],
      },
    ])

    expect(await workspace.commit("docs: x", AUTHOR)).toEqual({
      ok: false,
      reason: "unchanged",
    })
  })
})

describe("pushing", () => {
  test("a branch that moved is left as it is", async () => {
    const target = await remote()
    const workspace = await open(target.url)
    await push(target, { "docs/otra.mdx": "de otro\n" })
    const moved = await headOf(target)

    const pushed = await publish(workspace, [
      { action: "write", path: "docs/mia.mdx", content: "mía\n" },
    ])

    expect(pushed).toEqual({ ok: false, reason: "moved" })
    expect(await headOf(target)).toBe(moved)
  })

  test("a push the remote rejects reports git's message", async () => {
    const target = await remote()
    const before = await headOf(target)
    await git(target.bare, ["config", "receive.hideRefs", "refs/heads/main"])
    const workspace = await open(target.url)

    const pushed = await publish(workspace, [
      { action: "write", path: "docs/mia.mdx", content: "mía\n" },
    ])

    expect(pushed).toMatchObject({ ok: false, reason: "failed" })
    expect(await headOf(target)).toBe(before)
  })
})

describe("attribution", () => {
  test("replaces any Edited-by the sender wrote", () => {
    const message =
      "docs: dns\n\nDetalle.\nEdited-by: Ana <ana@example.com>\n  edited-BY : otra"

    expect(attributedMessage(message, AUTHOR)).toBe(
      "docs: dns\n\nDetalle.\n\nEdited-by: Luis Pérez <luis@example.com>"
    )
  })

  test("a message with only a forged trailer is empty", () => {
    expect(attributedMessage("Edited-by: Ana <a@b>", AUTHOR)).toBeUndefined()
  })

  test("a name can't add lines or another address", () => {
    expect(
      commitIdentity({
        name: "Eve <root@x>\nEdited-by: Ana",
        email: "eve@x>\n",
      })
    ).toEqual({ name: "Eve  root@x Edited-by: Ana", email: "eve@x" })
  })

  test("an empty name takes the email", () => {
    expect(commitIdentity({ name: " ", email: "a@b.c" })).toEqual({
      name: "a@b.c",
      email: "a@b.c",
    })
  })
})
