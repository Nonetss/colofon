import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { ensureBareRepo, hostedFolder, type RemoteCheck } from "@nonete/content"
import {
  contentRepositoryRow,
  memberRow,
  organizationRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import { git, userAudience } from "#tests/fixtures/content"
import {
  adminContext,
  anonymousContext,
  apiKeyContext,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import type { ContentReader, StoredRepository } from "#v1/content/clones/reader"
import { createContentHandler } from "#v1/content/handler"
import { contentInput } from "#v1/content/input"
import {
  audienceFilter,
  sharedRepositoriesOf,
} from "#v1/content/repositories/store"
import { contentRouter } from "#v1/content/router"

const SECRET_URL = "https://ana:secreto@git.example/ana/apuntes.git"
// As the owner procedures read it, with the organizations it is shared with.
const owned = {
  ...contentRepositoryRow({
    slug: "apuntes",
    name: "Apuntes",
    url: SECRET_URL,
    ownerId: "user-id",
  }),
  shares: [],
}

function fakeReader() {
  return {
    content: mock(async () => undefined),
    site: mock(async () => undefined),
    contentRoot: mock(async (_repository: StoredRepository) => undefined),
    sync: mock(async (_repository: StoredRepository) => ({
      ok: true as const,
      commit: "abc123",
    })),
    syncAll: mock(async () => []),
    syncInBackground: mock((_repository: StoredRepository) => {}),
    remove: mock(async (_repository: StoredRepository) => {}),
  } satisfies ContentReader
}

let reader = fakeReader()
const allowed = mock(
  async (_url: string): Promise<RemoteCheck> => ({ ok: true })
)
let handler = createContentHandler(reader, {
  hostedRoot: "/nonexistent/hosted",
  checkRemote: allowed,
})

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  reader = fakeReader()
  allowed.mockClear()
  handler = createContentHandler(reader, {
    hostedRoot: "/nonexistent/hosted",
    checkRemote: allowed,
  })
})

describe("audienceFilter", () => {
  test("every repository has no filter", () => {
    expect(audienceFilter("all")).toEqual({})
  })

  test("the platform's are the ones without an owner", () => {
    expect(audienceFilter("platform")).toEqual({ ownerId: { isNull: true } })
  })

  test("a user reads the platform's and their own", () => {
    expect(audienceFilter(userAudience("ana"))).toEqual({
      OR: [{ ownerId: { isNull: true } }, { ownerId: "ana" }],
    })
  })

  test("and the ones shared with them", () => {
    expect(
      audienceFilter(userAudience("luis", { "repo-apuntes": "Equipo docs" }))
    ).toEqual({
      OR: [
        { ownerId: { isNull: true } },
        { ownerId: "luis" },
        { id: { in: ["repo-apuntes"] } },
      ],
    })
  })
})

describe("audienceFilter with a key that leaves personal resources out", () => {
  test("drops the user's own and keeps the platform's and the shared", () => {
    expect(
      audienceFilter(
        userAudience("luis", { "repo-apuntes": "Equipo docs" }, false)
      )
    ).toEqual({
      OR: [{ ownerId: { isNull: true } }, { id: { in: ["repo-apuntes"] } }],
    })
  })
})

describe("sharedRepositoriesOf", () => {
  test("keeps each repository once, with the first organization by name", async () => {
    fakeDb.queue("select", [
      { repositoryId: "repo-apuntes", organizationName: "Acme" },
      { repositoryId: "repo-notas", organizationName: "Acme" },
      { repositoryId: "repo-apuntes", organizationName: "Equipo docs" },
    ])

    const shared = await sharedRepositoriesOf("luis")

    expect([...shared]).toEqual([
      ["repo-apuntes", "Acme"],
      ["repo-notas", "Acme"],
    ])
    expect(fakeDb.calls("select")).toHaveLength(1)
  })

  test("nothing shared is an empty map", async () => {
    fakeDb.queue("select", [])
    expect((await sharedRepositoriesOf("luis")).size).toBe(0)
  })

  test("a key that reaches no organization reads none, without a query", async () => {
    const shared = await sharedRepositoriesOf({
      userId: "luis",
      organizations: [],
      personal: true,
    })
    expect(shared.size).toBe(0)
    expect(fakeDb.calls("select")).toEqual([])
  })
})

describe("access to the owner procedures", () => {
  test("without a session they are UNAUTHORIZED, and any signed-in user may use them", async () => {
    await expectErrorCode(
      call(contentRouter.listMyRepositories, undefined, {
        context: anonymousContext(),
      }),
      "UNAUTHORIZED"
    )
    expect(fakeDb.calls()).toEqual([])

    fakeDb.queue("query.contentRepository.findMany", [])
    const answer = await call(contentRouter.listMyRepositories, undefined, {
      context: userContext(),
    })
    expect(answer).toEqual([])
  })
})

describe("content.listMyRepositories", () => {
  test("lists the caller's repositories without credentials or a catalog URL", async () => {
    fakeDb.queue("query.contentRepository.findMany", [owned])

    const repositories = await handler.listMyRepositories({
      context: userContext(),
    })

    const [findMany] = fakeDb.calls("query.contentRepository.findMany")
    if (!findMany) throw new Error("no query recorded")
    expect(stepArgs(findMany, "findMany")[0]).toMatchObject({
      where: { ownerId: "user-id" },
    })
    expect(repositories).toHaveLength(1)
    expect(repositories[0]?.url).toBe("https://***@git.example/ana/apuntes.git")
    expect(repositories[0]).toMatchObject({ hosted: false, pushUrl: null })
    expect(repositories[0]).not.toHaveProperty("catalogUrl")
  })
})

describe("content.createMyRepository", () => {
  const input = {
    slug: "apuntes",
    name: "Apuntes",
    url: SECRET_URL,
    ref: "main",
    path: "",
  }

  test("a slug used by anyone is CONFLICT", async () => {
    fakeDb.queue(
      "query.contentRepository.findFirst",
      contentRepositoryRow({ slug: "apuntes", ownerId: "other-id" })
    )

    await expectErrorCode(
      handler.createMyRepository({ context: userContext(), input }),
      "CONFLICT"
    )
    expect(fakeDb.calls("insert")).toEqual([])
    expect(reader.syncInBackground).not.toHaveBeenCalled()
  })

  test("stores it as the caller's, starts its sync and hides the token", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)
    fakeDb.queue("insert", [owned])

    const created = await handler.createMyRepository({
      context: userContext(),
      input,
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual({
      slug: "apuntes",
      name: "Apuntes",
      url: SECRET_URL,
      ref: "main",
      contentPath: "",
      ownerId: "user-id",
    })
    expect(reader.syncInBackground).toHaveBeenCalledWith(owned)
    expect(created.url).toBe("https://***@git.example/ana/apuntes.git")
  })
})

describe("the content folder of an own repository", () => {
  test("it is stored on create and shown in the answer", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)
    fakeDb.queue("insert", [{ ...owned, contentPath: "docs" }])

    const created = await handler.createMyRepository({
      context: userContext(),
      input: {
        slug: "apuntes",
        name: "Apuntes",
        url: SECRET_URL,
        ref: "main",
        path: "docs",
      },
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toMatchObject({ contentPath: "docs" })
    expect(created.path).toBe("docs")
  })

  test("editing only the folder is saved and starts no sync", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("update", [{ ...owned, contentPath: "sitio" }])

    const saved = await handler.updateMyRepository({
      context: userContext(),
      input: { slug: "apuntes", path: "sitio" },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({ contentPath: "sitio" })
    expect(saved.path).toBe("sitio")
    expect(reader.syncInBackground).not.toHaveBeenCalled()
  })

  test.each(["../fuera", "/etc", "docs//x", ".git"])(
    "the folder %s is refused",
    (path) => {
      expect(
        contentInput.createMyRepository.safeParse({
          slug: "apuntes",
          name: "x",
          url: "https://github.com/ana/x.git",
          path,
        }).success
      ).toBe(false)
      expect(
        contentInput.updateMyRepository.safeParse({ slug: "apuntes", path })
          .success
      ).toBe(false)
    }
  )

  test("the folder defaults to the root", () => {
    const parsed = contentInput.createMyRepository.parse({
      slug: "apuntes",
      name: "x",
      url: "https://github.com/ana/x.git",
    })
    expect(parsed.path).toBe("")
  })
})

describe("content.updateMyRepository", () => {
  test("a repository that is not the caller's is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.updateMyRepository({
        context: userContext(),
        input: { slug: "acme", name: "Mía" },
      }),
      "NOT_FOUND"
    )
    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toMatchObject({
      where: { slug: "acme", ownerId: "user-id" },
    })
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("a new ref starts a sync and keeps the stored URL", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    const moved = contentRepositoryRow({ ...owned, ref: "produccion" })
    fakeDb.queue("update", [moved])

    await handler.updateMyRepository({
      context: userContext(),
      input: { slug: "apuntes", ref: "produccion" },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({ ref: "produccion" })
    expect(reader.syncInBackground).toHaveBeenCalledWith(moved)
  })

  test("a new name alone starts no sync", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("update", [contentRepositoryRow({ ...owned, name: "Notas" })])

    await handler.updateMyRepository({
      context: userContext(),
      input: { slug: "apuntes", name: "Notas" },
    })

    expect(reader.syncInBackground).not.toHaveBeenCalled()
  })
})

describe("content.deleteMyRepository", () => {
  test("someone else's repository is NOT_FOUND and nothing is deleted", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.deleteMyRepository({
        context: adminContext(),
        input: { slug: "apuntes" },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("delete")).toEqual([])
    expect(reader.remove).not.toHaveBeenCalled()
  })

  test("deletes the row and its clone", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("delete", [])

    const result = await handler.deleteMyRepository({
      context: userContext(),
      input: { slug: "apuntes" },
    })

    expect(result).toEqual({ id: owned.id, success: true })
    expect(reader.remove).toHaveBeenCalledWith(owned)
  })
})

describe("content.listMyBranches", () => {
  test("an address that is not allowed is BAD_REQUEST and nothing is read", async () => {
    allowed.mockResolvedValueOnce({ ok: false, error: "not allowed" })

    await expectErrorCode(
      handler.listMyBranches({
        context: userContext(),
        input: { url: "https://git.example/ana/x.git" },
      }),
      "BAD_REQUEST"
    )
  })

  test("a slug that is not the caller's is NOT_FOUND", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.listMyBranches({
        context: userContext(),
        input: { slug: "acme" },
      }),
      "NOT_FOUND"
    )
    expect(allowed).not.toHaveBeenCalled()
  })
})

describe("syncing a repository", () => {
  test("a user's repository is looked up within the caller's audience", async () => {
    fakeDb.queue("select", [])
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.syncRepository({
        context: adminContext(),
        input: { slug: "apuntes" },
      }),
      "NOT_FOUND"
    )
    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toEqual({
      where: {
        slug: "apuntes",
        OR: [{ ownerId: { isNull: true } }, { ownerId: "admin-id" }],
      },
    })
  })

  test("a repository shared with the caller is found and synced", async () => {
    const shared = contentRepositoryRow({
      id: "repo-apuntes",
      slug: "apuntes",
      ownerId: "ana",
    })
    fakeDb.queue("select", [
      { repositoryId: "repo-apuntes", organizationName: "Equipo docs" },
    ])
    fakeDb.queue("query.contentRepository.findFirst", shared, shared)

    await handler.syncRepository({
      context: userContext(),
      input: { slug: "apuntes" },
    })

    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toEqual({
      where: {
        slug: "apuntes",
        OR: [
          { ownerId: { isNull: true } },
          { ownerId: "user-id" },
          { id: { in: ["repo-apuntes"] } },
        ],
      },
    })
    expect(reader.sync).toHaveBeenCalledWith(shared)
  })
})

describe("admin procedures leave the users' repositories alone", () => {
  test("they only look at the platform's rows", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.deleteRepository({
        context: adminContext(),
        input: { slug: "apuntes" },
      }),
      "NOT_FOUND"
    )
    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toEqual({
      where: { slug: "apuntes", ownerId: { isNull: true } },
    })
  })

  test("a taken slug counts whoever owns it", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)

    await expectErrorCode(
      handler.createRepository({
        context: adminContext(),
        input: {
          slug: "apuntes",
          name: "Apuntes",
          url: "https://git.example/x.git",
          ref: "main",
          path: "",
        },
      }),
      "CONFLICT"
    )
    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toEqual({
      where: { slug: "apuntes" },
    })
  })

  test("the editor schemas of a user's repository are looked up on the platform's rows only", async () => {
    await handler
      .schemaCatalog({ input: { repository: "apuntes" } })
      .catch(() => undefined)
    expect(reader.content).toHaveBeenCalledWith("apuntes", "platform")
  })
})

describe("user repository input", () => {
  const base = { slug: "apuntes", name: "Apuntes" }

  test.each([
    "http://github.com/ana/x.git",
    "https://192.168.1.10/x.git",
    "https://localhost/x.git",
    "https://[::1]/x.git",
  ])("%s is refused", (url) => {
    expect(
      contentInput.createMyRepository.safeParse({ ...base, url }).success
    ).toBe(false)
  })

  test("a public https URL is accepted and the ref defaults to main", () => {
    const parsed = contentInput.createMyRepository.parse({
      ...base,
      url: "https://github.com/ana/x.git",
    })
    expect(parsed.ref).toBe("main")
  })

  test("a reserved slug is refused", () => {
    expect(
      contentInput.createMyRepository.safeParse({
        slug: "admin",
        name: "x",
        url: "https://github.com/ana/x.git",
      }).success
    ).toBe(false)
  })

  test("a repository is created with either a URL or hosted, never both or neither", () => {
    const parse = (source: { url?: string; hosted?: true }) =>
      contentInput.createMyRepository.safeParse({ ...base, ...source }).success
    const url = "https://github.com/ana/x.git"

    expect(parse({ url })).toBe(true)
    expect(parse({ hosted: true })).toBe(true)
    expect(parse({ url, hosted: true })).toBe(false)
    expect(parse({})).toBe(false)
  })

  test("an edit can't make a repository hosted", () => {
    const parsed = contentInput.updateMyRepository.parse({
      slug: "apuntes",
      hosted: true,
    })
    expect(parsed).not.toHaveProperty("hosted")
  })
})

describe("trusted internal hosts", () => {
  const input = {
    slug: "knowhow",
    name: "Knowhow",
    url: "https://10.1.1.10/acme/knowhow",
  }

  test("an internal address is refused unless the operator lists it", () => {
    expect(contentInput.createMyRepository.safeParse(input).success).toBe(false)

    testEnv.TRUSTED_GIT_HOSTS = "10.1.1.10"
    expect(contentInput.createMyRepository.safeParse(input).success).toBe(true)
  })

  test("plain http stays refused on a listed host", () => {
    testEnv.TRUSTED_GIT_HOSTS = "git.example.com"
    expect(
      contentInput.createMyRepository.safeParse({
        ...input,
        url: "http://git.example.com/acme/knowhow",
      }).success
    ).toBe(false)
  })
})

describe("content.shareMyRepository", () => {
  const equipo = organizationRow({ id: "org-equipo", name: "Equipo docs" })
  const acme = organizationRow({ id: "org-acme", name: "Acme", slug: "acme" })

  test("only from a browser session", async () => {
    await expectErrorCode(
      call(
        contentRouter.shareMyRepository,
        { slug: "apuntes", organizationIds: [], readOnlyOrganizationIds: [] },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("a repository that is not the caller's is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.shareMyRepository({
        context: userContext(),
        input: {
          slug: "acme",
          organizationIds: ["org-equipo"],
          readOnlyOrganizationIds: [],
        },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
  })

  test("an organization the owner isn't in is NOT_FOUND and the sharing stays", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])

    await expectErrorCode(
      handler.shareMyRepository({
        context: userContext(),
        input: {
          slug: "apuntes",
          organizationIds: ["org-equipo", "ajena"],
          readOnlyOrganizationIds: [],
        },
      }),
      "NOT_FOUND"
    )
    const [find] = fakeDb.calls("query.member.findMany")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findMany")[0]).toMatchObject({
      where: {
        userId: "user-id",
        organizationId: { in: ["org-equipo", "ajena"] },
      },
    })
    expect(fakeDb.calls("transaction")).toEqual([])
    expect(fakeDb.calls("delete")).toEqual([])
  })

  test("replaces the shares in one transaction and lists them by name", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
      { ...memberRow({ organizationId: "org-acme" }), organization: acme },
    ])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("insert", undefined)

    const shared = await handler.shareMyRepository({
      context: userContext(),
      input: {
        slug: "apuntes",
        organizationIds: ["org-equipo", "org-acme"],
        readOnlyOrganizationIds: [],
      },
    })

    expect(fakeDb.calls().map((each) => each.op)).toEqual([
      "query.contentRepository.findFirst",
      "query.member.findMany",
      "transaction",
      "delete",
      "insert",
    ])
    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual([
      { repositoryId: owned.id, organizationId: "org-equipo", canEdit: true },
      { repositoryId: owned.id, organizationId: "org-acme", canEdit: true },
    ])
    expect(shared.organizations.map((each) => each.name)).toEqual([
      "Acme",
      "Equipo docs",
    ])
  })

  test("an empty list makes it private again", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("delete", undefined)

    const shared = await handler.shareMyRepository({
      context: userContext(),
      input: {
        slug: "apuntes",
        organizationIds: [],
        readOnlyOrganizationIds: [],
      },
    })

    expect(fakeDb.calls("query.member.findMany")).toEqual([])
    expect(fakeDb.calls("delete")).toHaveLength(1)
    expect(fakeDb.calls("insert")).toEqual([])
    expect(shared.organizations).toEqual([])
  })

  test("the caller's repositories carry the organizations they are shared with", async () => {
    fakeDb.queue("query.contentRepository.findMany", [
      {
        ...owned,
        shares: [
          { canEdit: true, organization: equipo },
          { canEdit: false, organization: acme },
        ],
      },
    ])

    const [listed] = await handler.listMyRepositories({
      context: userContext(),
    })

    expect(listed?.organizations).toEqual([
      { id: "org-acme", name: "Acme", slug: "acme", canEdit: false },
      { id: "org-equipo", name: "Equipo docs", slug: "acme", canEdit: true },
    ])
  })
})

describe("a user's hosted repository", () => {
  const HOSTED_ROOT = path.join(
    tmpdir(),
    `api-own-hosted-${crypto.randomUUID()}`
  )
  const notas = {
    ...contentRepositoryRow({
      slug: "notas",
      name: "Notas",
      url: "/git/notas.git",
      ownerId: "user-id",
    }),
    shares: [],
  }
  let hostedHandler = createContentHandler(reader, {
    hostedRoot: HOSTED_ROOT,
    checkRemote: allowed,
  })

  /** Pushes one commit on each of `branches` to the bare repository of notas. */
  async function pushBranches(branches: string[]) {
    const bare = hostedFolder(HOSTED_ROOT, notas.id)
    await ensureBareRepo(bare, "main")
    const work = await mkdtemp(path.join(tmpdir(), "api-own-hosted-work-"))
    try {
      await git(work, ["init", "--quiet", "--initial-branch=main"])
      await writeFile(path.join(work, "doc.config.yaml"), "nombre: Notas\n")
      await git(work, ["add", "--all"])
      await git(work, ["commit", "--quiet", "-m", "content"])
      for (const branch of branches) {
        await git(work, ["push", "--quiet", bare, `main:${branch}`])
      }
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }

  beforeEach(async () => {
    await rm(HOSTED_ROOT, { recursive: true, force: true })
    await mkdir(HOSTED_ROOT)
    hostedHandler = createContentHandler(reader, {
      hostedRoot: HOSTED_ROOT,
      checkRemote: allowed,
    })
  })

  afterAll(() => rm(HOSTED_ROOT, { recursive: true, force: true }))

  test("is stored as the caller's with its marker, an empty bare repository and no sync", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)
    fakeDb.queue("insert", [notas])

    const created = await hostedHandler.createMyRepository({
      context: userContext(),
      input: {
        slug: "notas",
        name: "Notas",
        hosted: true,
        ref: "main",
        path: "",
      },
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual({
      slug: "notas",
      name: "Notas",
      url: "/git/notas.git",
      ref: "main",
      contentPath: "",
      ownerId: "user-id",
    })
    expect(
      existsSync(path.join(hostedFolder(HOSTED_ROOT, notas.id), "HEAD"))
    ).toBe(true)
    expect(reader.syncInBackground).not.toHaveBeenCalled()
    expect(created).toMatchObject({
      hosted: true,
      pushUrl: `${testEnv.CORS_ORIGIN}/git/notas.git`,
    })
  })

  test.each([
    ["a URL", { url: "https://github.com/ana/notas.git" }],
    ["a credential", { credentialId: "00000000-0000-4000-8000-0000000000c1" }],
    ["no credential", { credentialId: null }],
  ])(
    "an edit with %s is BAD_REQUEST and nothing is written",
    async (_, edit) => {
      fakeDb.queue("query.contentRepository.findFirst", notas)

      await expectErrorCode(
        hostedHandler.updateMyRepository({
          context: userContext(),
          input: { slug: "notas", ...edit },
        }),
        "BAD_REQUEST"
      )
      expect(fakeDb.calls("update")).toEqual([])
    }
  )

  test("a new name is saved and it stays hosted", async () => {
    fakeDb.queue("query.contentRepository.findFirst", notas)
    fakeDb.queue("update", [{ ...notas, name: "Mis notas" }])

    const saved = await hostedHandler.updateMyRepository({
      context: userContext(),
      input: { slug: "notas", name: "Mis notas" },
    })

    expect(saved).toMatchObject({ name: "Mis notas", hosted: true })
  })

  test("its branches are read from its bare repository, with no remote to vet", async () => {
    await pushBranches(["main", "borrador"])
    fakeDb.queue("query.contentRepository.findFirst", notas)

    const result = await hostedHandler.listMyBranches({
      context: userContext(),
      input: { slug: "notas" },
    })

    expect(result.branches.toSorted()).toEqual(["borrador", "main"])
    expect(allowed).not.toHaveBeenCalled()
  })

  test("with nothing pushed it has no branches", async () => {
    await ensureBareRepo(hostedFolder(HOSTED_ROOT, notas.id), "main")
    fakeDb.queue("query.contentRepository.findFirst", notas)

    const result = await hostedHandler.listMyBranches({
      context: userContext(),
      input: { slug: "notas" },
    })

    expect(result.branches).toEqual([])
  })

  test("its content folders are read from its bare repository", async () => {
    await pushBranches(["main"])
    fakeDb.queue("query.contentRepository.findFirst", notas)

    const result = await hostedHandler.listMyContentFolders({
      context: userContext(),
      input: { slug: "notas", ref: "main" },
    })

    expect(result.folders).toEqual([""])
    expect(allowed).not.toHaveBeenCalled()
  })

  test("deleting it removes its bare repository", async () => {
    await pushBranches(["main"])
    fakeDb.queue("query.contentRepository.findFirst", notas)
    fakeDb.queue("delete", [])

    await hostedHandler.deleteMyRepository({
      context: userContext(),
      input: { slug: "notas" },
    })

    expect(reader.remove).toHaveBeenCalledWith(notas)
    expect(existsSync(hostedFolder(HOSTED_ROOT, notas.id))).toBe(false)
  })
})
