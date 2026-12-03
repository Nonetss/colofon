import { afterEach, describe, expect, mock, test } from "bun:test"
import { rename, symlink } from "node:fs/promises"
import path from "node:path"
import {
  CONTENT_SITE,
  createContentFolder,
  createContentRemote,
  memoryRepositoryStore,
  storedRepository,
} from "#tests/fixtures/content"
import { createContentReader, readerRoutesOf } from "#v1/content/clones/reader"
import { gitSourceOf } from "#v1/content/git/hosting"

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

function fakeLogger() {
  return { info: mock(() => {}), warn: mock(() => {}) }
}

/** A reader over a clone root holding `files` in the folder of each repository. */
async function readerWith(
  repositories = [storedRepository()],
  files: Record<string, string> = {}
) {
  const root = await createContentFolder(files)
  cleanups.push(root.remove)
  const logger = fakeLogger()
  const store = memoryRepositoryStore(repositories)
  const reader = createContentReader({
    cloneRoot: root.root,
    repositories: store,
    resolveSource: (stored) => gitSourceOf(stored, "/nonexistent/hosted"),
    logger,
  })
  return { reader, root, logger, store }
}

function inClone(id: string, files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [`${id}/${file}`, text])
  )
}

async function remote(files: Record<string, string>, date?: string) {
  const created = await createContentRemote(files, date)
  cleanups.push(created.remove)
  return created.url
}

describe("contentReader.site", () => {
  test("an unknown slug is undefined", async () => {
    const { reader } = await readerWith()
    expect(await reader.site("inexistente", "all")).toBeUndefined()
  })

  test("a repository not cloned yet has no pages", async () => {
    const { reader } = await readerWith()
    const read = await reader.site("documentacion", "all")
    expect(read?.site).toBeUndefined()
  })

  test("the pages of a checkout are read once", async () => {
    const repository = storedRepository()
    const { reader } = await readerWith(
      [repository],
      inClone(repository.id, CONTENT_SITE)
    )
    const first = await reader.site("documentacion", "all")
    const second = await reader.site("documentacion", "all")
    expect(first?.site).toBeDefined()
    expect(second?.site).toBe(first?.site)
  })

  test("a successful sync drops the pages, so the next read sees the new checkout", async () => {
    const before = await remote(CONTENT_SITE)
    const after = await remote({
      ...CONTENT_SITE,
      "docs/red/vpn.mdx": "---\ntitle: VPN\ndescription: Túnel\n---\n",
    })
    const repository = storedRepository({ url: before })
    const { reader } = await readerWith([repository])

    await reader.sync(repository)
    const first = await reader.site("documentacion", "all")
    expect(first?.site?.pages.has("red/vpn")).toBe(false)

    await reader.sync({ ...repository, url: after })
    const second = await reader.site("documentacion", "all")
    expect(second?.site?.pages.has("red/vpn")).toBe(true)
  })

  test("page problems are logged once per checkout, naming the repository", async () => {
    const repository = storedRepository()
    const { reader, logger } = await readerWith(
      [repository],
      inClone(repository.id, CONTENT_SITE)
    )
    await reader.site("documentacion", "all")
    await reader.site("documentacion", "all")
    const pageWarnings = logger.warn.mock.calls.filter((args: unknown[]) =>
      args.includes("Content pages have problems")
    )
    expect(pageWarnings).toHaveLength(1)
    expect(JSON.stringify(pageWarnings[0])).toContain("documentacion")
  })

  test("a broken diagram is logged with the page problems, once per checkout", async () => {
    const repository = storedRepository()
    const { reader, logger } = await readerWith(
      [repository],
      inClone(repository.id, {
        ...CONTENT_SITE,
        "diagrams/red.json": '{ "title": "Red" "desc": "x" }',
      })
    )
    await reader.site("documentacion", "all")
    await reader.site("documentacion", "all")
    const pageWarnings = logger.warn.mock.calls.filter((args: unknown[]) =>
      args.includes("Content pages have problems")
    )
    expect(pageWarnings).toHaveLength(1)
    expect(JSON.stringify(pageWarnings[0])).toContain("diagrams/red.json")
  })
})

describe("contentReader.site after a sync", () => {
  const NEW_PAGE = {
    "docs/red/vpn.mdx": "---\ntitle: VPN\ndescription: Túnel\n---\n",
  }

  /** A reader that has synced a remote's repository and read its pages. */
  async function syncedReader() {
    const origin = await createContentRemote(CONTENT_SITE)
    cleanups.push(origin.remove)
    const repository = storedRepository({ url: origin.url })
    const context = await readerWith([repository])
    await context.reader.sync(repository)
    const first = await context.reader.site("documentacion", "all")
    return { ...context, origin, repository, first: first?.site }
  }

  test("the same commit keeps the pages", async () => {
    const { reader, repository, first } = await syncedReader()
    await reader.sync(repository)
    const second = await reader.site("documentacion", "all")
    expect(first).toBeDefined()
    expect(second?.site).toBe(first)
  })

  test("a new commit builds them again", async () => {
    const { reader, repository, origin } = await syncedReader()
    await origin.push(NEW_PAGE)
    await reader.sync(repository)
    const second = await reader.site("documentacion", "all")
    expect(second?.site?.pages.has("red/vpn")).toBe(true)
  })

  test("the first sync after a start drops the pages read from the disk", async () => {
    const { root, store, repository } = await syncedReader()
    const restarted = createContentReader({
      cloneRoot: root.root,
      repositories: store,
      resolveSource: (stored) => gitSourceOf(stored, "/nonexistent/hosted"),
      logger: fakeLogger(),
    })
    const before = await restarted.site("documentacion", "all")
    await restarted.sync(repository)
    const after = await restarted.site("documentacion", "all")
    expect(after?.site).not.toBe(before?.site)
  })

  test("another ref at the same commit builds them again", async () => {
    const { reader, repository, first } = await syncedReader()
    await reader.sync({ ...repository, ref: "refs/heads/main" })
    const second = await reader.site("documentacion", "all")
    expect(second?.site).not.toBe(first)
  })

  test("pages left without dates are built again by the next sync", async () => {
    const { reader, root, repository, origin } = await syncedReader()
    await origin.push(NEW_PAGE)
    await reader.sync(repository)
    const head = path.join(root.root, repository.id, ".git", "HEAD")
    await rename(head, `${head}.away`)
    const undated = await reader.site("documentacion", "all")
    await rename(`${head}.away`, head)
    expect(undated?.site?.pages.get("red/dns")?.header.editado).toBeNull()

    await reader.sync(repository)
    const dated = await reader.site("documentacion", "all")
    expect(dated?.site?.pages.get("red/dns")?.header.editado).not.toBeNull()
  })

  test("a changed slug gives the new routes", async () => {
    const { reader, store, repository } = await syncedReader()
    store.rows[0] = { ...repository, slug: "manual" }
    const read = await reader.site("manual", "all")
    const pages = JSON.stringify([...(read?.site?.pages.values() ?? [])])
    expect(pages).toContain('"/manual/')
    expect(pages).not.toContain('"/documentacion/')
  })

  test("a read that started before a sync does not keep its pages", async () => {
    const { reader, store, repository, origin } = await syncedReader()
    await origin.push(NEW_PAGE)
    const find = store.find
    const gate = Promise.withResolvers<void>()
    store.find = async (slug, audience) => {
      store.find = find
      await gate.promise
      return find(slug, audience)
    }
    const slow = reader.site("documentacion", "all")
    await reader.sync(repository)
    gate.resolve()
    const early = await slow
    const next = await reader.site("documentacion", "all")
    expect(next?.site).not.toBe(early?.site)
  })
})

describe("contentReader edit dates", () => {
  test("a synced repository's pages are dated with their files' last commit", async () => {
    const url = await remote(CONTENT_SITE, "2026-03-02T10:00:00+01:00")
    const repository = storedRepository({ url })
    const { reader, logger } = await readerWith([repository])

    await reader.sync(repository)
    const read = await reader.site("documentacion", "all")
    expect(read?.site?.pages.get("red/dns")?.header.editado).toBe("2026-03-02")
    const dateWarnings = logger.warn.mock.calls.filter((args: unknown[]) =>
      args.includes("Edit dates could not be read; pages have none")
    )
    expect(dateWarnings).toHaveLength(0)
  })

  test("a folder git can't read still gives pages, without dates, and logs it naming the repository", async () => {
    const repository = storedRepository()
    const { reader, logger } = await readerWith(
      [repository],
      inClone(repository.id, CONTENT_SITE)
    )
    const read = await reader.site("documentacion", "all")
    expect(read?.site?.pages.get("red/dns")?.header.editado).toBeNull()
    const dateWarnings = logger.warn.mock.calls.filter((args: unknown[]) =>
      args.includes("Edit dates could not be read; pages have none")
    )
    expect(dateWarnings).toHaveLength(1)
    expect(JSON.stringify(dateWarnings[0])).toContain("documentacion")
  })
})

describe("readerRoutesOf", () => {
  test("pages go under the slug and files under the docs API, encoded", () => {
    const routes = readerRoutesOf("acme")
    expect(routes.routeOf("")).toBe("/acme")
    expect(routes.routeOf("red/dns")).toBe("/acme/red/dns")
    expect(routes.fileUrlOf("red/img/mapa de red.svg")).toBe(
      "/api/v1/docs/acme/files/red/img/mapa%20de%20red.svg"
    )
  })
})

function under(folder: string, files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [`${folder}/${file}`, text])
  )
}

describe("contentReader with a content folder", () => {
  const repository = storedRepository({ contentPath: "docs" })

  test("the site is read from the folder and the files outside it are ignored", async () => {
    const { reader } = await readerWith(
      [repository],
      inClone(repository.id, {
        "doc.config.yaml": 'name: Raíz\ncontract: "2"\n',
        "catalog/raiz/_type.yaml":
          "name: Raíz\nplural: Raíces\nfields:\n  x: { type: text }\n",
        ...under("docs", CONTENT_SITE),
      })
    )
    const read = await reader.site("documentacion", "all")
    expect(read?.declarations?.config.name).toBe("Knowhow")
    expect([...(read?.declarations?.types.keys() ?? [])].toSorted()).toEqual([
      "maquinas",
      "ubicaciones",
    ])
    expect(read?.site?.pages.has("red/dns")).toBe(true)
  })

  test("a folder missing from the checkout is a repository without content, logged once", async () => {
    const missing = storedRepository({ contentPath: "sitio" })
    const { reader, logger } = await readerWith(
      [missing],
      inClone(missing.id, CONTENT_SITE)
    )
    expect((await reader.site("documentacion", "all"))?.site).toBeUndefined()
    await reader.site("documentacion", "all")
    const warnings = logger.warn.mock.calls.filter((args: unknown[]) =>
      args.includes("Content folder is unusable; serving no content")
    )
    expect(warnings).toHaveLength(1)
    expect(JSON.stringify(warnings[0])).toContain("documentacion")
  })

  test("a symbolic link out of the clone serves nothing from outside", async () => {
    const outside = await createContentFolder(CONTENT_SITE)
    cleanups.push(outside.remove)
    const { reader, root } = await readerWith(
      [repository],
      inClone(repository.id, { "README.md": "x" })
    )
    await symlink(outside.root, path.join(root.root, repository.id, "docs"))
    const read = await reader.site("documentacion", "all")
    expect(read?.declarations).toBeUndefined()
    expect(read?.site).toBeUndefined()
    expect(await reader.contentRoot(repository)).toBeUndefined()
  })

  test("changing the content folder serves the other folder of the same clone", async () => {
    const stored = storedRepository({ contentPath: "uno" })
    const files = inClone(stored.id, {
      "uno/doc.config.yaml": 'name: Uno\ncontract: "2"\n',
      "dos/doc.config.yaml": 'name: Dos\ncontract: "2"\n',
    })
    const { reader, store } = await readerWith([stored], files)
    expect(
      (await reader.site("documentacion", "all"))?.declarations?.config.name
    ).toBe("Uno")

    store.rows[0] = { ...stored, contentPath: "dos" }
    expect(
      (await reader.site("documentacion", "all"))?.declarations?.config.name
    ).toBe("Dos")
  })

  test("the content root is the clone joined with the folder", async () => {
    const { reader, root } = await readerWith(
      [repository],
      inClone(repository.id, under("docs", CONTENT_SITE))
    )
    expect(await reader.contentRoot(repository)).toBe(
      path.join(root.root, repository.id, "docs")
    )
    expect(await reader.contentRoot({ ...repository, contentPath: "" })).toBe(
      path.join(root.root, repository.id)
    )
  })

  test("a synced repository's pages are dated from the files under the folder", async () => {
    const url = await remote(
      under("docs", CONTENT_SITE),
      "2026-03-02T10:00:00+01:00"
    )
    const stored = storedRepository({ url, contentPath: "docs" })
    const { reader } = await readerWith([stored])

    await reader.sync(stored)
    const read = await reader.site("documentacion", "all")
    expect(read?.site?.pages.get("red/dns")?.header.editado).toBe("2026-03-02")
  })
})
