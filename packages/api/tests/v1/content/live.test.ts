import { beforeEach, describe, expect, mock, test } from "bun:test"
import type { RemoteCheck } from "@nonete/content"
import {
  type ContentRepositoryRow,
  contentRepositoryRow,
  memberRow,
  organizationRow,
  stepArgs,
} from "@nonete/db/testing"
import { userContext } from "#tests/fixtures/context"
import { fakeDb } from "#tests/fixtures/db"
import { resetEnv } from "#tests/fixtures/env"
import { expectErrorCode } from "#tests/fixtures/errors"
import { liveCalls, resetLive, setLiveAudience } from "#tests/fixtures/live"
import type { ContentReader, StoredRepository } from "#v1/content/clones/reader"
import { createContentHandler } from "#v1/content/handler"
import { repositoryStore } from "#v1/content/repositories/store"
import type { LiveChange, LiveTarget } from "#v1/live/notifier/notifier"

// The `repositories` changes pushed to open pages: a user's repository,
// written by its owner, by a member choosing its folder, or by a sync.

const context = userContext()
const OWNER_ID = "user-id"
const apuntes = contentRepositoryRow({
  id: "repo-apuntes",
  slug: "apuntes",
  name: "Apuntes",
  url: "https://git.example/ana/apuntes.git",
  ownerId: OWNER_ID,
})
// As the owner procedures read it, with the organizations it is shared with.
const owned = { ...apuntes, shares: [] }
const target: LiveTarget = {
  kind: "repository",
  id: "repo-apuntes",
  ownerId: OWNER_ID,
}
const changed: LiveChange = { targets: [target], topics: ["repositories"] }

function fakeReader(hasFolder = false) {
  return {
    content: mock(async () => undefined),
    site: mock(async () => undefined),
    contentRoot: mock(
      async (_repository: StoredRepository): Promise<string | undefined> => {
        if (hasFolder) return "/clone/sitio"
        return undefined
      }
    ),
    sync: mock(async (_repository: StoredRepository) => ({
      ok: true as const,
      commit: "abc123",
    })),
    syncAll: mock(async () => []),
    syncInBackground: mock((_repository: StoredRepository) => {}),
    remove: mock(async (_repository: StoredRepository) => {}),
  } satisfies ContentReader
}

const allowed = mock(
  async (_url: string): Promise<RemoteCheck> => ({ ok: true })
)

function handlerWith(reader: ContentReader) {
  return createContentHandler(reader, {
    hostedRoot: "/nonexistent/hosted",
    checkRemote: allowed,
  })
}

let handler = handlerWith(fakeReader())

beforeEach(() => {
  fakeDb.reset()
  resetEnv()
  resetLive()
  handler = handlerWith(fakeReader())
})

describe("content.createMyRepository", () => {
  const input = {
    slug: "apuntes",
    name: "Apuntes",
    url: apuntes.url,
    ref: "main",
    path: "",
  }

  test("a created repository is pushed to its owner", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)
    fakeDb.queue("insert", [apuntes])

    await handler.createMyRepository({ context, input })

    expect(liveCalls.published).toEqual([changed])
  })

  test("a taken slug publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", apuntes)

    await expectErrorCode(
      handler.createMyRepository({ context, input }),
      "CONFLICT"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("content.updateMyRepository", () => {
  test("a saved change is pushed to everyone who sees it", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("update", [{ ...apuntes, name: "Notas" }])

    await handler.updateMyRepository({
      context,
      input: { slug: "apuntes", name: "Notas" },
    })

    expect(liveCalls.published).toEqual([changed])
  })

  test("nothing to change publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)

    await handler.updateMyRepository({ context, input: { slug: "apuntes" } })

    expect(fakeDb.calls("update")).toEqual([])
    expect(liveCalls.published).toEqual([])
  })

  test("another user's repository publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.updateMyRepository({
        context,
        input: { slug: "ajeno", name: "Mía" },
      }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("content.shareMyRepository", () => {
  const equipo = organizationRow({ id: "org-equipo", name: "Equipo docs" })

  test("reaches those who saw it before and those who see it now", async () => {
    setLiveAudience(["user-id", "user-luis"])
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("query.member.findMany", [
      { ...memberRow({ organizationId: "org-equipo" }), organization: equipo },
    ])
    fakeDb.queue("delete", undefined)
    fakeDb.queue("insert", undefined)

    await handler.shareMyRepository({
      context,
      input: {
        slug: "apuntes",
        organizationIds: ["org-equipo"],
        readOnlyOrganizationIds: [],
      },
    })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: ["user-id", "user-luis"], ...changed },
    ])
  })

  test("an organization the owner isn't in publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("query.member.findMany", [])

    await expectErrorCode(
      handler.shareMyRepository({
        context,
        input: {
          slug: "apuntes",
          organizationIds: ["ajena"],
          readOnlyOrganizationIds: [],
        },
      }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("content.setMyRepositoryEditing", () => {
  test("a new lock is pushed to everyone who sees it", async () => {
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("update", [{ ...apuntes, mcpEditing: false }])

    await handler.setMyRepositoryEditing({
      context,
      input: { slug: "apuntes", enabled: false },
    })

    expect(liveCalls.published).toEqual([changed])
  })

  test("another user's repository publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.setMyRepositoryEditing({
        context,
        input: { slug: "ajeno", enabled: false },
      }),
      "NOT_FOUND"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("content.deleteMyRepository", () => {
  test("reaches those who saw it before it was deleted", async () => {
    setLiveAudience(["user-id", "user-luis"])
    fakeDb.queue("query.contentRepository.findFirst", owned)
    fakeDb.queue("delete", [])

    await handler.deleteMyRepository({ context, input: { slug: "apuntes" } })

    expect(liveCalls.audience).toEqual([[target]])
    expect(liveCalls.published).toEqual([
      { users: ["user-id", "user-luis"], ...changed },
    ])
  })

  test("another user's repository publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)

    await expectErrorCode(
      handler.deleteMyRepository({ context, input: { slug: "ajeno" } }),
      "NOT_FOUND"
    )
    expect(liveCalls.audience).toEqual([])
    expect(liveCalls.published).toEqual([])
  })
})

describe("content.updateSharedRepositoryPath", () => {
  // Ana's repository, shared with the caller through an organization.
  const shared = { ...apuntes, ownerId: "ana", contentPath: "docs" }
  const sharedWithCaller = [
    { repositoryId: "repo-apuntes", organizationName: "Equipo docs" },
  ]

  test("a member's new folder is pushed with its owner", async () => {
    handler = handlerWith(fakeReader(true))
    fakeDb.queue("select", sharedWithCaller)
    fakeDb.queue("query.contentRepository.findFirst", shared)
    fakeDb.queue("update", [{ ...shared, contentPath: "sitio" }])
    fakeDb.queue("query.contentRepository.findMany", [])
    fakeDb.queue("select", [])

    await handler.updateSharedRepositoryPath({
      context,
      input: { slug: "apuntes", path: "sitio" },
    })

    expect(liveCalls.published).toEqual([
      {
        ...changed,
        targets: [{ kind: "repository", id: "repo-apuntes", ownerId: "ana" }],
      },
    ])
  })

  test("the same folder publishes nothing", async () => {
    fakeDb.queue("select", sharedWithCaller)
    fakeDb.queue("query.contentRepository.findFirst", shared)
    fakeDb.queue("query.contentRepository.findMany", [])
    fakeDb.queue("select", [])

    await handler.updateSharedRepositoryPath({
      context,
      input: { slug: "apuntes", path: "docs" },
    })

    expect(liveCalls.published).toEqual([])
  })

  test("a folder the clone doesn't have publishes nothing", async () => {
    fakeDb.queue("select", sharedWithCaller)
    fakeDb.queue("query.contentRepository.findFirst", shared)

    await expectErrorCode(
      handler.updateSharedRepositoryPath({
        context,
        input: { slug: "apuntes", path: "no-existe" },
      }),
      "BAD_REQUEST"
    )
    expect(liveCalls.published).toEqual([])
  })
})

describe("repositoryStore.recordSync", () => {
  /** What the row showed of its last sync before this one. */
  function queueBefore(
    overrides: Partial<
      Pick<ContentRepositoryRow, "ownerId" | "lastCommit" | "lastSyncError">
    > = {}
  ) {
    fakeDb.queue("query.contentRepository.findFirst", {
      ownerId: OWNER_ID,
      lastCommit: "abc123",
      lastSyncError: null,
      ...overrides,
    })
    fakeDb.queue("update", undefined)
  }

  test("a new commit is pushed to everyone who sees the repository", async () => {
    queueBefore()

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "def456",
    })

    const [update] = fakeDb.calls("update")
    if (!update) throw new Error("no update recorded")
    expect(stepArgs(update, "set")[0]).toMatchObject({ lastCommit: "def456" })
    expect(liveCalls.published).toEqual([changed])
  })

  test("the first sync is pushed", async () => {
    queueBefore({ lastCommit: null })

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "abc123",
    })

    expect(liveCalls.published).toEqual([changed])
  })

  test("a sync that fails after a good one is pushed", async () => {
    queueBefore()

    await repositoryStore.recordSync("repo-apuntes", {
      ok: false,
      error: "remote unreachable",
    })

    expect(liveCalls.published).toEqual([changed])
  })

  test("a good sync after a failure is pushed, even on the same commit", async () => {
    queueBefore({ lastSyncError: "remote unreachable" })

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "abc123",
    })

    expect(liveCalls.published).toEqual([changed])
  })

  test("the same commit again is stored and publishes nothing", async () => {
    queueBefore()

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "abc123",
    })

    expect(fakeDb.calls("update")).toHaveLength(1)
    expect(liveCalls.published).toEqual([])
  })

  test("the same failure again publishes nothing", async () => {
    queueBefore({ lastSyncError: "remote unreachable" })

    await repositoryStore.recordSync("repo-apuntes", {
      ok: false,
      error: "remote unreachable",
    })

    expect(liveCalls.published).toEqual([])
  })

  test("a platform repository publishes nothing", async () => {
    queueBefore({ ownerId: null })

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "def456",
    })

    expect(fakeDb.calls("update")).toHaveLength(1)
    expect(liveCalls.published).toEqual([])
  })

  test("a repository deleted during its sync publishes nothing", async () => {
    fakeDb.queue("query.contentRepository.findFirst", undefined)
    fakeDb.queue("update", undefined)

    await repositoryStore.recordSync("repo-apuntes", {
      ok: true,
      commit: "def456",
    })

    expect(liveCalls.published).toEqual([])
  })
})
