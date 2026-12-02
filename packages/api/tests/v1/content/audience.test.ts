import { afterEach, describe, expect, mock, test } from "bun:test"
import type { RemoteCheck } from "@nonete/content"
import { fullViewer } from "#shared/api-keys/request"
import {
  createContentFolder,
  createContentRemote,
  memoryRepositoryStore,
  storedRepository,
  userAudience,
} from "#tests/fixtures/content"
import {
  audienceOfUser,
  createContentReader,
  isVisibleTo,
} from "#v1/content/clones/reader"
import { gitSourceOf } from "#v1/content/git/hosting"

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

const acme = storedRepository({ id: "repo-acme", slug: "acme", name: "Acme" })
const apuntes = storedRepository({
  id: "repo-apuntes",
  slug: "apuntes",
  name: "Apuntes",
  ownerId: "ana",
})

describe("isVisibleTo", () => {
  test("a platform repository is visible to every audience", () => {
    expect(isVisibleTo(acme, "all")).toBe(true)
    expect(isVisibleTo(acme, "platform")).toBe(true)
    expect(isVisibleTo(acme, userAudience("luis"))).toBe(true)
  })

  test("a user's repository is visible to its owner and to a full read only", () => {
    expect(isVisibleTo(apuntes, userAudience("ana"))).toBe(true)
    expect(isVisibleTo(apuntes, "all")).toBe(true)
    expect(isVisibleTo(apuntes, userAudience("luis"))).toBe(false)
    expect(isVisibleTo(apuntes, "platform")).toBe(false)
  })

  test("the owner's repository is hidden from a key without personal resources unless it is shared", () => {
    expect(isVisibleTo(apuntes, userAudience("ana", {}, false))).toBe(false)
    expect(
      isVisibleTo(
        apuntes,
        userAudience("ana", { "repo-apuntes": "Acme" }, false)
      )
    ).toBe(true)
    expect(isVisibleTo(acme, userAudience("ana", {}, false))).toBe(true)
  })

  test("a repository shared with the reader is visible to them", () => {
    const shared = userAudience("luis", { "repo-apuntes": "Equipo docs" })
    expect(isVisibleTo(apuntes, shared)).toBe(true)
    expect(isVisibleTo(apuntes, userAudience("pablo"))).toBe(false)
  })

  test("a user's audience carries what is shared with them; without one, the platform's alone", async () => {
    const store = memoryRepositoryStore([], {
      ana: new Map([["repo-x", "Acme"]]),
    })
    expect(await audienceOfUser(null, store)).toBe("platform")
    expect(await audienceOfUser(fullViewer("ana"), store)).toEqual(
      userAudience("ana", { "repo-x": "Acme" })
    )
    expect(await audienceOfUser(fullViewer("luis"), store)).toEqual(
      userAudience("luis")
    )
  })
})

async function readerWith(
  checkRemote: (url: string) => Promise<RemoteCheck> = async () => ({
    ok: true,
  })
) {
  const root = await createContentFolder({})
  cleanups.push(root.remove)
  const store = memoryRepositoryStore([acme, apuntes])
  const reader = createContentReader({
    cloneRoot: root.root,
    repositories: store,
    resolveSource: (stored) => gitSourceOf(stored, "/nonexistent/hosted"),
    logger: { info: mock(() => {}), warn: mock(() => {}) },
    checkRemote,
  })
  return { reader, store }
}

describe("contentReader audiences", () => {
  test("another user's repository is as unknown as a missing one", async () => {
    const { reader } = await readerWith()
    expect(await reader.site("apuntes", userAudience("luis"))).toBeUndefined()
    expect(await reader.content("apuntes", "platform")).toBeUndefined()
    expect(await reader.site("apuntes", userAudience("ana"))).toBeDefined()
  })

  test("a repository shared with the reader is read as by its owner", async () => {
    const { reader } = await readerWith()
    const luis = userAudience("luis", { "repo-apuntes": "Equipo docs" })
    expect(await reader.site("apuntes", luis)).toBeDefined()
  })

  test("the periodic sync reaches every repository, whoever owns it", async () => {
    const { reader } = await readerWith()
    const outcomes = await reader.syncAll()
    expect(
      outcomes.map(({ repository }) => repository.slug).toSorted()
    ).toEqual(["acme", "apuntes"])
  })
})

describe("syncing a user's repository", () => {
  test("a remote that is not allowed fails the sync without any git", async () => {
    const check = mock(
      async (_url: string): Promise<RemoteCheck> => ({
        ok: false,
        error: "The remote host is not allowed",
      })
    )
    const { reader, store } = await readerWith(check)

    const result = await reader.sync(apuntes)

    expect(result).toEqual({
      ok: false,
      error: "The remote host is not allowed",
    })
    expect(check).toHaveBeenCalledWith(apuntes.url)
    expect(store.recorded).toEqual([{ id: apuntes.id, result }])
  })

  test("a platform repository is not vetted", async () => {
    const check = mock(
      async (_url: string): Promise<RemoteCheck> => ({ ok: true })
    )
    const remote = await createContentRemote()
    cleanups.push(remote.remove)
    const { reader } = await readerWith(check)

    const result = await reader.sync({ ...acme, url: remote.url })

    expect(result.ok).toBe(true)
    expect(check).not.toHaveBeenCalled()
  })
})
