import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  mock,
  test,
} from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import {
  ensureBareRepo,
  hostedFolder,
  type RemoteCheck,
  type SyncResult,
} from "@nonete/content"
import { contentRepositoryRow, stepArgs } from "@nonete/db/testing"
import { call } from "@orpc/server"
import { CONTENT_SITE, git } from "#tests/fixtures/content"
import {
  adminContext,
  anonymousContext,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import type { StoredRepository } from "#v1/content/clones/reader"
import {
  createContentEditingHandler,
  pushFailureMessage,
} from "#v1/content-editing/handler"
import { contentEditingInput } from "#v1/content-editing/input"
import { contentEditingRouter } from "#v1/content-editing/router"

// Real git on hosted repositories in a temp folder; only the database and the
// site's sync are fakes. `user-id` is the caller.

let base: string
let hostedRoot: string
let sequence = 0

beforeAll(async () => {
  base = await mkdtemp(path.join(tmpdir(), "api-editing-"))
  hostedRoot = path.join(base, "hosted")
})

afterAll(() => rm(base, { recursive: true, force: true }))

type Repository = {
  row: ReturnType<typeof contentRepositoryRow>
  bare: string
  work: string
  head: () => Promise<string>
  commit: (files: Record<string, string>) => Promise<void>
}

async function output(cwd: string, args: string[]): Promise<string> {
  const child = Bun.spawn(["git", ...args], { cwd, stdout: "pipe" })
  return (await new Response(child.stdout).text()).trim()
}

/** A hosted repository of the caller's holding `files` on main. */
async function repository(
  files: Record<string, string> = CONTENT_SITE,
  overrides: Partial<ReturnType<typeof contentRepositoryRow>> = {}
): Promise<Repository> {
  sequence += 1
  const row = contentRepositoryRow({
    id: `repo-${sequence}`,
    slug: "apuntes",
    url: "/git/apuntes.git",
    ownerId: "user-id",
    ...overrides,
  })
  const bare = hostedFolder(hostedRoot, row.id)
  await ensureBareRepo(bare, "main")
  const work = path.join(base, `work-${sequence}`)
  await git(base, ["init", "--quiet", "--initial-branch=main", work])
  const commit = async (changes: Record<string, string>) => {
    for (const [file, text] of Object.entries(changes)) {
      const target = path.join(work, file)
      await mkdir(path.dirname(target), { recursive: true })
      await writeFile(target, text)
    }
    await git(work, ["add", "--all"])
    await git(work, ["commit", "--quiet", "-m", "content"])
    await git(work, ["push", "--quiet", bare, "main"])
  }
  if (Object.keys(files).length > 0) await commit(files)
  return {
    row,
    bare,
    work,
    head: () => output(bare, ["rev-parse", "main"]),
    commit,
  }
}

type Access = { shared?: boolean; editable?: boolean; locked?: unknown[] }

/** Queues what finding the repository and deciding who may edit it read. */
function found(row: Repository["row"], access: Access = {}) {
  const share = { repositoryId: row.id, organizationName: "Equipo" }
  const shared = access.shared === true ? [share] : []
  const editable = access.editable === true ? [{ repositoryId: row.id }] : []
  fakeDb.queue("select", shared, editable)
  fakeDb.queue("query.contentRepository.findFirst", row)
  fakeDb.queue("query.contentRepository.findMany", access.locked ?? [])
}

let synced: (repository: StoredRepository) => Promise<SyncResult>
const sync = mock((repository: StoredRepository) => synced(repository))
const checkRemote = mock(
  async (_url: string): Promise<RemoteCheck> => ({ ok: true })
)
let handler = createContentEditingHandler({
  reader: { sync },
  hostedRoot: "",
})

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  sync.mockClear()
  checkRemote.mockClear()
  checkRemote.mockImplementation(async () => ({ ok: true }))
  synced = async (stored) => ({
    ok: true,
    commit: await output(hostedFolder(hostedRoot, stored.id), [
      "rev-parse",
      "main",
    ]),
  })
  handler = createContentEditingHandler({
    reader: { sync },
    hostedRoot,
    checkRemote,
  })
})

const NEW_PAGE = {
  action: "write" as const,
  path: "docs/red/vpn.mdx",
  content: "---\ntitle: VPN\ndescription: Sobre la VPN\n---\n\nTexto.\n",
}

function commitTo(
  target: Repository,
  overrides: Partial<Parameters<typeof handler.commitChanges>[0]["input"]> = {}
) {
  return target.head().then((head) =>
    handler.commitChanges({
      context: userContext(),
      input: {
        slug: "apuntes",
        base: head,
        message: "docs: vpn",
        changes: [NEW_PAGE],
        ...overrides,
      },
    })
  )
}

describe("access", () => {
  test("without a session every procedure is UNAUTHORIZED", async () => {
    const context = anonymousContext()

    await expectErrorCode(
      call(
        contentEditingRouter.listSourceFiles,
        { slug: "apuntes" },
        { context }
      ),
      "UNAUTHORIZED"
    )
    await expectErrorCode(
      call(
        contentEditingRouter.commitChanges,
        { slug: "apuntes", message: "x", changes: [NEW_PAGE] },
        { context }
      ),
      "UNAUTHORIZED"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("a repository the caller can't read is NOT_FOUND", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "ajeno" },
      }),
      "NOT_FOUND"
    )
  })

  test.each<[string, Partial<Repository["row"]>, Access]>([
    ["a read-only member", { ownerId: "ana" }, { shared: true }],
    ["the owner of a locked repository", { mcpEditing: false }, {}],
    ["a user on a platform repository", { ownerId: null }, {}],
  ])("%s is FORBIDDEN to read and to commit", async (_who, row, access) => {
    const target = await repository(CONTENT_SITE, row)
    const before = await target.head()
    const context = userContext()

    found(target.row, access)
    await expectErrorCode(
      handler.listSourceFiles({ context, input: { slug: "apuntes" } }),
      "FORBIDDEN"
    )
    found(target.row, access)
    await expectErrorCode(
      handler.readSourceFiles({
        context,
        input: { slug: "apuntes", paths: ["menu.yaml"] },
      }),
      "FORBIDDEN"
    )
    found(target.row, access)
    await expectErrorCode(commitTo(target), "FORBIDDEN")
    expect(await target.head()).toBe(before)
    expect(sync).not.toHaveBeenCalled()
  })
})

describe("the git source", () => {
  test("a ref that is not a branch is CONFLICT", async () => {
    const target = await repository(CONTENT_SITE, { ref: "v1" })
    found(target.row)

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "apuntes" },
      }),
      "CONFLICT"
    )
  })

  test("a content folder that is a file is CONFLICT", async () => {
    const target = await repository({ sitio: "x\n" }, { contentPath: "sitio" })
    found(target.row)

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "apuntes" },
      }),
      "CONFLICT"
    )
  })

  test("a repository git can't read is BAD_GATEWAY", async () => {
    const row = contentRepositoryRow({
      id: "no-existe",
      slug: "apuntes",
      url: "/git/apuntes.git",
      ownerId: "user-id",
    })
    found(row)

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "apuntes" },
      }),
      "BAD_GATEWAY"
    )
  })

  test("a user's remote that is not allowed is BAD_REQUEST", async () => {
    checkRemote.mockImplementation(async () => ({ ok: false, error: "no" }))
    found(
      contentRepositoryRow({
        slug: "apuntes",
        url: "https://git.example/ana/apuntes.git",
        ownerId: "user-id",
      })
    )

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "apuntes" },
      }),
      "BAD_REQUEST"
    )
    expect(checkRemote).toHaveBeenCalledWith(
      "https://git.example/ana/apuntes.git"
    )
  })

  test("a credential that can't be used is PRECONDITION_FAILED", async () => {
    found(
      contentRepositoryRow({
        slug: "apuntes",
        ownerId: "user-id",
        credentialId: "00000000-0000-4000-8000-0000000000c1",
      })
    )
    // The credential's own lookup, after the two of the permission.
    fakeDb.queue("select", [])

    await expectErrorCode(
      handler.listSourceFiles({
        context: userContext(),
        input: { slug: "apuntes" },
      }),
      "PRECONDITION_FAILED"
    )
  })
})

describe("listing and reading", () => {
  test("lists the content files with the branch and its head", async () => {
    const target = await repository({
      ...CONTENT_SITE,
      "src/index.ts": "export {}\n",
    })
    found(target.row)

    const listing = await handler.listSourceFiles({
      context: userContext(),
      input: { slug: "apuntes" },
    })

    expect(listing).toMatchObject({
      branch: "main",
      head: await target.head(),
      truncated: false,
    })
    const paths = listing.files.map((file) => file.path)
    expect(paths).toContain("docs/red/dns.mdx")
    expect(paths).not.toContain("src/index.ts")
  })

  test("a member with edit permission reads the source", async () => {
    const target = await repository(CONTENT_SITE, { ownerId: "ana" })
    found(target.row, { shared: true, editable: true })

    const read = await handler.readSourceFiles({
      context: userContext(),
      input: { slug: "apuntes", paths: ["docs/red/dns.mdx"] },
    })

    expect(read).toEqual({
      branch: "main",
      head: await target.head(),
      files: [
        {
          path: "docs/red/dns.mdx",
          kind: "text",
          content: "---\ntitle: DNS\n---\n",
        },
      ],
    })
  })

  test("a path outside the content is BAD_REQUEST", async () => {
    const target = await repository()
    found(target.row)

    await expectErrorCode(
      handler.readSourceFiles({
        context: userContext(),
        input: { slug: "apuntes", paths: ["menu.yaml", "../src/index.ts"] },
      }),
      "BAD_REQUEST"
    )
  })

  test("a missing file is NOT_FOUND", async () => {
    const target = await repository()
    found(target.row)

    await expectErrorCode(
      handler.readSourceFiles({
        context: userContext(),
        input: { slug: "apuntes", paths: ["docs/no.mdx"] },
      }),
      "NOT_FOUND"
    )
  })
})

describe("committing", () => {
  test("pushes one commit as the caller, syncs and answers it", async () => {
    const target = await repository()
    found(target.row)

    const result = await commitTo(target)

    expect(result).toEqual({
      branch: "main",
      commit: await target.head(),
      synced: true,
      syncError: null,
      problems: [],
    })
    expect(
      await output(target.bare, ["log", "-1", "--format=%an <%ae>%n%B", "main"])
    ).toBe(
      "user name <user@example.com>\ndocs: vpn\n\nEdited-by: user name <user@example.com>"
    )
    expect(sync).toHaveBeenCalledTimes(1)
  })

  test("returns the problems the change introduces", async () => {
    const target = await repository()
    found(target.row)

    const result = await commitTo(target, {
      changes: [
        {
          ...NEW_PAGE,
          content:
            "---\ntitle: VPN\ndescription: Sobre la VPN\n---\n\n[Nada](nada.mdx)\n",
        },
      ],
    })

    expect(result.problems.map((problem) => problem.file)).toEqual([
      "docs/red/vpn.mdx",
    ])
  })

  test("the owner starts the site of an empty repository", async () => {
    const target = await repository({})
    found(target.row)

    const result = await handler.commitChanges({
      context: userContext(),
      input: {
        slug: "apuntes",
        message: "docs: empezar",
        changes: Object.entries(CONTENT_SITE).map(([file, content]) => ({
          action: "write" as const,
          path: file,
          content,
        })),
      },
    })

    expect(result.commit).toBe(await target.head())
  })

  test("a member can't start a site in a folder without one", async () => {
    const target = await repository(CONTENT_SITE, {
      ownerId: "ana",
      contentPath: "otra",
    })
    const before = await target.head()
    found(target.row, { shared: true, editable: true })

    await expectErrorCode(commitTo(target), "FORBIDDEN")
    expect(await target.head()).toBe(before)
  })

  test.each<[string, Parameters<typeof commitTo>[1]]>([
    [
      "a file outside the content",
      {
        changes: [
          NEW_PAGE,
          { action: "write", path: ".github/workflows/ci.yml", content: "x" },
        ],
      },
    ],
    [
      "a text that is not there",
      {
        changes: [
          NEW_PAGE,
          {
            action: "replace",
            path: "docs/index.mdx",
            old: "nada",
            new: "x",
          },
        ],
      },
    ],
    [
      "a configuration that breaks the site",
      {
        changes: [
          { action: "write", path: "doc.config.yaml", content: "roto: 1\n" },
        ],
      },
    ],
    [
      "changes that change nothing",
      {
        changes: [
          {
            action: "write",
            path: "docs/index.mdx",
            content: "---\ntitle: Inicio\n---\n",
          },
        ],
      },
    ],
    ["a message with only a forged trailer", { message: "Edited-by: x" }],
  ])("%s is BAD_REQUEST and nothing is pushed", async (_what, overrides) => {
    const target = await repository()
    const before = await target.head()
    found(target.row)

    await expectErrorCode(commitTo(target, overrides), "BAD_REQUEST")
    expect(await target.head()).toBe(before)
    expect(sync).not.toHaveBeenCalled()
  })

  test.each([
    ["an old head", "0000000000000000000000000000000000000000"],
    ["no head", undefined],
  ])("%s is CONFLICT", async (_what, head) => {
    const target = await repository()
    const before = await target.head()
    found(target.row)

    await expectErrorCode(commitTo(target, { base: head }), "CONFLICT")
    expect(await target.head()).toBe(before)
  })

  test("two commits from the same head: only one gets in", async () => {
    const target = await repository()
    const head = await target.head()
    // Both read their permission before either clones.
    const share = { repositoryId: target.row.id }
    fakeDb.queue("select", [], [], [share], [share])
    fakeDb.queue("query.contentRepository.findFirst", target.row, target.row)
    fakeDb.queue("query.contentRepository.findMany", [], [])
    const input = {
      slug: "apuntes",
      base: head,
      message: "docs: vpn",
      changes: [NEW_PAGE],
    }

    const results = await Promise.allSettled([
      handler.commitChanges({ context: userContext(), input }),
      handler.commitChanges({ context: userContext(), input }),
    ])

    expect(results.map((result) => result.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(await output(target.bare, ["rev-list", "--count", "main"])).toBe("2")
  })

  test("a rejected push is BAD_GATEWAY", async () => {
    const target = await repository()
    const before = await target.head()
    await git(target.bare, ["config", "receive.hideRefs", "refs/heads/main"])
    found(target.row)

    await expectErrorCode(
      handler.commitChanges({
        context: userContext(),
        input: {
          slug: "apuntes",
          base: before,
          message: "docs: vpn",
          changes: [NEW_PAGE],
        },
      }),
      "BAD_GATEWAY"
    )
    expect(sync).not.toHaveBeenCalled()
  })

  test("a rejected push without a saved login asks for one", async () => {
    const bare = await repository(CONTENT_SITE, { ownerId: null })
    await git(bare.bare, ["config", "receive.hideRefs", "refs/heads/main"])
    // An external platform repository with no credential, here on disk.
    found({ ...bare.row, url: `file://${bare.bare}` })

    const refused = handler.commitChanges({
      context: adminContext(),
      input: {
        slug: "apuntes",
        base: await bare.head(),
        message: "docs: vpn",
        changes: [NEW_PAGE],
      },
    })

    await expect(refused).rejects.toThrow(
      "El repositorio no tiene ninguna credencial de git"
    )
    await expect(refused).rejects.toThrow("git push failed")
  })

  test.each<[string, Partial<Repository["row"]>, string]>([
    [
      "a saved credential",
      { credentialId: "00000000-0000-4000-8000-0000000000c1" },
      "comprueba que el token tenga permiso de escritura",
    ],
    [
      "a login in its URL",
      { url: "https://ana:token@git.example/ana/apuntes.git" },
      "comprueba que el token tenga permiso de escritura",
    ],
    [
      "no login at all",
      { url: "https://git.example/ana/apuntes.git" },
      "El repositorio no tiene ninguna credencial de git",
    ],
  ])("a push failure with %s says what to check", (_what, row, expected) => {
    const message = pushFailureMessage(
      contentRepositoryRow(row),
      "git push failed: x"
    )

    expect(message).toContain(expected)
    expect(message).toEndWith("git push failed: x")
  })

  test("a hosted repository has no login to check", () => {
    const message = pushFailureMessage(
      contentRepositoryRow({ slug: "apuntes", url: "/git/apuntes.git" }),
      "git push failed: x"
    )

    expect(message).toBe("No se pudo subir el commit: git push failed: x")
  })

  test.each<[string, () => Promise<SyncResult>]>([
    ["fails", async () => ({ ok: false, error: "sin red" })],
    [
      "throws",
      async () => {
        throw new Error("sin red")
      },
    ],
  ])("a sync that %s doesn't undo the commit", async (_how, failing) => {
    const target = await repository()
    found(target.row)
    synced = failing

    const result = await commitTo(target)

    expect(result).toMatchObject({
      commit: await target.head(),
      synced: false,
      syncError: "sin red",
    })
  })

  test("syncs again when the sync it joined missed the commit", async () => {
    const target = await repository()
    found(target.row)
    const fresh = synced
    synced = async (stored) => {
      synced = fresh
      return { ok: true, commit: `anterior-de-${stored.id}` }
    }

    const result = await commitTo(target)

    expect(result.synced).toBe(true)
    expect(sync).toHaveBeenCalledTimes(2)
  })

  test("looks the repository up within what the caller reads", async () => {
    const target = await repository()
    found(target.row)

    await commitTo(target)

    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toMatchObject({
      where: { slug: "apuntes" },
    })
  })
})

describe("input", () => {
  const base = { slug: "apuntes", message: "x", changes: [NEW_PAGE] }

  test("takes at most 50 changes and 20 paths", () => {
    expect(
      contentEditingInput.commitChanges.safeParse({
        ...base,
        changes: Array.from({ length: 51 }, () => NEW_PAGE),
      }).success
    ).toBe(false)
    expect(
      contentEditingInput.readSourceFiles.safeParse({
        slug: "apuntes",
        paths: Array.from({ length: 21 }, () => "menu.yaml"),
      }).success
    ).toBe(false)
  })

  test.each([
    { ...base, changes: [] },
    { ...base, message: "  " },
    {
      ...base,
      changes: [{ action: "replace", path: "menu.yaml", old: "", new: "x" }],
    },
    { ...base, changes: [{ action: "move", path: "menu.yaml" }] },
  ])("refuses %j", (value) => {
    expect(contentEditingInput.commitChanges.safeParse(value).success).toBe(
      false
    )
  })
})
