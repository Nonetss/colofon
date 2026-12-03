import { beforeEach, describe, expect, mock, test } from "bun:test"
import {
  contentRepositoryRow,
  memberRow,
  organizationRow,
  stepArgs,
} from "@nonete/db/testing"
import { call } from "@orpc/server"
import type { Context } from "#context"
import {
  adminContext,
  apiKeyContext,
  userContext,
} from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv, testEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import type { ContentReader, StoredRepository } from "#v1/content/clones/reader"
import { createContentHandler } from "#v1/content/handler"
import {
  type EditingFacts,
  editingFactsOf,
  editingProblemOf,
  remoteKeyOf,
} from "#v1/content/repositories/editing"
import { contentRouter } from "#v1/content/router"

const URL_OF_APUNTES = "https://git.example/ana/apuntes.git"

const apuntes = contentRepositoryRow({
  id: "repo-apuntes",
  slug: "apuntes",
  url: URL_OF_APUNTES,
  ownerId: "user-id",
})

const locked = { ...apuntes, mcpEditing: false }

const platform = contentRepositoryRow({ slug: "manual" })

function facts(overrides: Partial<EditingFacts> = {}): EditingFacts {
  return {
    locked: [],
    sharedToEdit: new Set(),
    ownerEdits: true,
    ...overrides,
  }
}

const owner = { id: "user-id", role: "user" }
const member = { id: "luis", role: "user" }
const admin = { id: "root", role: "admin" }

function adminApiKeyContext(): Context {
  return {
    ...adminContext(),
    headers: new Headers({ "x-api-key": "colofon_test-key" }),
  }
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
let handler = createContentHandler(reader, {
  hostedRoot: "/nonexistent/hosted",
})

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  reader = fakeReader()
  handler = createContentHandler(reader, { hostedRoot: "/nonexistent/hosted" })
})

describe("remote keys", () => {
  test.each([
    "https://git.example/ana/apuntes",
    "https://git.example/ana/apuntes/",
    "https://GIT.example/Ana/Apuntes.git",
    "https://git.example./ana/apuntes.git",
    "https://git.example:443/ana//apuntes.git/",
    "https://luis:token@git.example/ana/%61puntes.git",
  ])("%s is the same remote", (url) => {
    expect(remoteKeyOf(url)).toBe(remoteKeyOf(URL_OF_APUNTES))
  })

  test.each([
    "https://git.example/ana/otro.git",
    "https://git.example:8443/ana/apuntes.git",
    "https://other.example/ana/apuntes.git",
  ])("%s is another remote", (url) => {
    expect(remoteKeyOf(url)).not.toBe(remoteKeyOf(URL_OF_APUNTES))
  })
})

describe("who may edit", () => {
  test("the owner", () => {
    expect(editingProblemOf(owner, apuntes, facts())).toBeUndefined()
  })

  test("the owner of a key without personal resources, only through a share that allows it", () => {
    const key = { ownerEdits: false }

    expect(editingProblemOf(owner, apuntes, facts(key))).toBe("read-only")
    expect(
      editingProblemOf(
        owner,
        apuntes,
        facts({ ...key, sharedToEdit: new Set(["repo-apuntes"]) })
      )
    ).toBeUndefined()
  })

  test("a member with edit permission, and not one without", () => {
    const shared = facts({ sharedToEdit: new Set(["repo-apuntes"]) })

    expect(editingProblemOf(member, apuntes, shared)).toBeUndefined()
    expect(editingProblemOf(member, apuntes, facts())).toBe("read-only")
  })

  test("an admin gets no more on someone's repository", () => {
    expect(editingProblemOf(admin, apuntes, facts())).toBe("read-only")
  })

  test("only admins on a platform repository", () => {
    expect(editingProblemOf(admin, platform, facts())).toBeUndefined()
    expect(editingProblemOf(member, platform, facts())).toBe("admins-only")
  })

  test("nobody on a locked one, its owner and admins included", () => {
    expect(editingProblemOf(owner, locked, facts())).toBe("locked")
    expect(
      editingProblemOf(admin, { ...platform, mcpEditing: false }, facts())
    ).toBe("locked")
  })

  test("the lock covers the same remote added again by its owner", () => {
    const again = { ...apuntes, id: "repo-2", url: `${URL_OF_APUNTES}/` }

    expect(editingProblemOf(owner, again, facts({ locked: [apuntes] }))).toBe(
      "locked"
    )
  })

  test("a platform lock covers anyone's copy of the remote", () => {
    const platformLock = { url: URL_OF_APUNTES, ownerId: null }

    expect(
      editingProblemOf(owner, apuntes, facts({ locked: [platformLock] }))
    ).toBe("locked")
  })

  test("another user's lock does not reach the owner", () => {
    const theirs = { url: URL_OF_APUNTES, ownerId: "luis" }

    expect(
      editingProblemOf(owner, apuntes, facts({ locked: [theirs] }))
    ).toBeUndefined()
  })

  test.each([
    "/git/manual.git",
    "/GIT/manual.git",
    "//git/manual.git",
    "/%67it/manual.git",
  ])("never through the platform's own git URL (%s)", (path) => {
    const url = `${testEnv.CORS_ORIGIN}${path}`

    expect(editingProblemOf(owner, { ...apuntes, url }, facts())).toBe(
      "platform-git"
    )
  })

  test("a hosted repository of the platform is edited like any other", () => {
    const hosted = { ...apuntes, url: "/git/apuntes.git" }

    expect(editingProblemOf(owner, hosted, facts())).toBeUndefined()
  })

  test("reads the locked repositories and the shares that can edit", async () => {
    fakeDb.queue("query.contentRepository.findMany", [locked])
    fakeDb.queue("select", [{ repositoryId: "repo-otro" }])

    const read = await editingFactsOf("luis")

    expect(read.ownerEdits).toBe(true)
    expect(read.locked).toEqual([locked])
    expect([...read.sharedToEdit]).toEqual(["repo-otro"])
    const [find] = fakeDb.calls("query.contentRepository.findMany")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findMany")[0]).toMatchObject({
      where: { mcpEditing: false },
    })
    const [select] = fakeDb.calls("select")
    if (!select) throw new Error("no select recorded")
    expect(stepArgs(select, "where")).toHaveLength(1)
  })
})

describe("the facts of a key", () => {
  test("without personal resources the owner doesn't edit for being one", async () => {
    fakeDb.queue("query.contentRepository.findMany", [])
    fakeDb.queue("select", [])

    const read = await editingFactsOf({
      userId: "luis",
      organizations: ["org-a"],
      personal: false,
    })

    expect(read.ownerEdits).toBe(false)
  })
})

describe("setting the lock", () => {
  const owned = { ...apuntes, shares: [] }

  test("an owner's lock is not set with an API key", async () => {
    await expectErrorCode(
      call(
        contentRouter.setMyRepositoryEditing,
        { slug: "apuntes", enabled: true },
        { context: apiKeyContext() }
      ),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test.each([
    ["a user", userContext()],
    ["an admin's API key", adminApiKeyContext()],
  ])("a platform lock is not set by %s", async (_who, context) => {
    await expectErrorCode(
      call(
        contentRouter.setRepositoryEditing,
        { slug: "manual", enabled: true },
        { context }
      ),
      "FORBIDDEN"
    )
    expect(fakeDb.calls()).toEqual([])
  })

  test("another user's repository is NOT_FOUND and nothing is written", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.setMyRepositoryEditing({
        context: userContext(),
        input: { slug: "ajeno", enabled: false },
      }),
      "NOT_FOUND"
    )
    expect(fakeDb.calls("update")).toEqual([])
  })

  test("the owner locks it", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("update", [locked])

    const saved = await handler.setMyRepositoryEditing({
      context: userContext(),
      input: { slug: "apuntes", enabled: false },
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toEqual({ mcpEditing: false })
    expect(saved.mcpEditing).toBe(false)
  })

  test("an admin locks a platform repository, and only a platform one", async () => {
    fakeDb.queue("query.contentRepository.findFirst", platform)
    fakeDb.queue("update", [{ ...platform, mcpEditing: false }])

    const saved = await handler.setRepositoryEditing({
      input: { slug: "manual", enabled: false },
    })

    const [find] = fakeDb.calls("query.contentRepository.findFirst")
    if (!find) throw new Error("no query recorded")
    expect(stepArgs(find, "findFirst")[0]).toEqual({
      where: { slug: "manual", ownerId: { isNull: true } },
    })
    expect(saved.mcpEditing).toBe(false)
  })
})

describe("a locked repository with an API key", () => {
  const lockedOwned = { ...locked, shares: [] }
  const lockedPlatform = { ...platform, mcpEditing: false }
  const OTHER = "https://git.example/ana/otro.git"

  test.each([
    [
      "the owner changing its URL",
      () =>
        handler.updateMyRepository({
          context: apiKeyContext(),
          input: { slug: "apuntes", url: OTHER },
        }),
    ],
    [
      "the owner deleting it",
      () =>
        handler.deleteMyRepository({
          context: apiKeyContext(),
          input: { slug: "apuntes" },
        }),
    ],
    [
      "an admin changing its URL",
      () =>
        handler.updateRepository({
          context: adminApiKeyContext(),
          input: { slug: "apuntes", url: OTHER },
        }),
    ],
    [
      "an admin making it hosted",
      () =>
        handler.updateRepository({
          context: adminApiKeyContext(),
          input: { slug: "apuntes", hosted: true },
        }),
    ],
    [
      "an admin deleting it",
      () =>
        handler.deleteRepository({
          context: adminApiKeyContext(),
          input: { slug: "apuntes" },
        }),
    ],
  ])("refuses %s and writes nothing", async (_what, run) => {
    fakeDb.queue("query.contentRepository.findFirst", lockedOwned)

    await expectErrorCode(run(), "FORBIDDEN")
    expect(fakeDb.calls("update")).toEqual([])
    expect(fakeDb.calls("delete")).toEqual([])
    expect(reader.remove).not.toHaveBeenCalled()
  })

  test("its name still changes", async () => {
    fakeDb.queue("query.contentRepository.findFirst", lockedOwned)
    fakeDb.queue("update", [{ ...locked, name: "Otro nombre" }])

    const saved = await handler.updateMyRepository({
      context: apiKeyContext(),
      input: { slug: "apuntes", name: "Otro nombre" },
    })

    expect(saved.name).toBe("Otro nombre")
  })

  test("the browser can still delete it", async () => {
    fakeDb.queue("query.contentRepository.findFirst", lockedPlatform)
    fakeDb.queue("delete", undefined)

    const deleted = await handler.deleteRepository({
      context: adminContext(),
      input: { slug: "manual" },
    })

    expect(deleted.success).toBe(true)
  })
})

describe("sharing with a permission", () => {
  const equipo = organizationRow({ id: "org-equipo", name: "Equipo docs" })
  const acme = organizationRow({ id: "org-acme", name: "Acme", slug: "acme" })
  const memberships = [
    { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    { ...memberRow({ organizationId: "org-acme" }), organization: acme },
  ]
  const owned = { ...apuntes, shares: [] }

  test("a read-only organization that is not shared with is BAD_REQUEST", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)

    await expectErrorCode(
      handler.shareMyRepository({
        context: userContext(),
        input: {
          slug: "apuntes",
          organizationIds: ["org-equipo"],
          readOnlyOrganizationIds: ["org-acme"],
        },
      }),
      "BAD_REQUEST"
    )
    expect(fakeDb.calls("transaction")).toEqual([])
  })

  test("writes and returns each organization's permission", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("query.member.findMany", memberships)
    fakeDb.queue("delete", undefined)
    fakeDb.queue("insert", undefined)

    const shared = await handler.shareMyRepository({
      context: userContext(),
      input: {
        slug: "apuntes",
        organizationIds: ["org-equipo", "org-acme"],
        readOnlyOrganizationIds: ["org-acme"],
      },
    })

    const [insert] = fakeDb.calls("insert")
    if (!insert) throw new Error("no insert recorded")
    expect(stepArgs(insert, "values")[0]).toEqual([
      {
        repositoryId: "repo-apuntes",
        organizationId: "org-equipo",
        canEdit: true,
      },
      {
        repositoryId: "repo-apuntes",
        organizationId: "org-acme",
        canEdit: false,
      },
    ])
    expect(shared.organizations.map(({ canEdit }) => canEdit)).toEqual([
      false,
      true,
    ])
  })
})

describe("what a member sees of a shared repository", () => {
  const theirs = { ...apuntes, ownerId: "ana" }
  const shares = [{ repositoryId: "repo-apuntes", organizationName: "Equipo" }]

  test.each([
    ["can edit it", theirs, [{ repositoryId: "repo-apuntes" }], true],
    ["only reads it", theirs, [], false],
    [
      "can't edit a locked one",
      { ...theirs, mcpEditing: false },
      [{ repositoryId: "repo-apuntes" }],
      false,
    ],
  ])("says the member %s", async (_name, row, editable, expected) => {
    fakeDb.queue("select", shares, editable)
    fakeDb.queue("query.contentRepository.findMany", [row], [])

    const [listed] = await handler.listSharedRepositories({
      context: userContext(),
    })

    expect(listed?.editable).toBe(expected)
    expect(listed).not.toHaveProperty("mcpEditing")
  })
})
