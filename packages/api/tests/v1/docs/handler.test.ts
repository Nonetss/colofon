import { afterEach, describe, expect, mock, test } from "bun:test"
import { symlink } from "node:fs/promises"
import path from "node:path"
import {
  CONTENT_SITE,
  createContentFolder,
  createContentRemote,
  memoryRepositoryStore,
  storedRepository,
} from "#tests/fixtures/content"
import { adminContext, userContext } from "#tests/fixtures/context"
import { expectErrorCode } from "#tests/fixtures/errors"
import {
  createContentReader,
  type SharedRepositories,
  type StoredRepository,
} from "#v1/content/clones/reader"
import { gitSourceOf } from "#v1/content/git/hosting"
import { createDocsHandler } from "#v1/docs/handler"
import { docsInput } from "#v1/docs/input"

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

const acme = storedRepository({ id: "repo-acme", slug: "acme", name: "Acme" })
const trabajo = storedRepository({
  id: "repo-trabajo",
  slug: "trabajo",
  name: "Trabajo",
})

const SITE: Record<string, string> = {
  ...CONTENT_SITE,
  "doc.config.yaml": [
    "name: Knowhow",
    "description: La red de Acme",
    'contract: "2"',
    "header:",
    "  ver:",
    "    type: list",
    "    optional: true",
    "    label: Ver también",
    "    of: { type: page }",
    "  maquinas:",
    "    type: list",
    "    optional: true",
    "    of: { type: ref, to: maquinas }",
  ].join("\n"),
  "docs/index.mdx": "---\ntitle: Inicio\ndescription: Portada\n---\n",
  "docs/red/index.mdx": "---\ntitle: Red\ndescription: La red\n---\n",
  "docs/red/dns.mdx": [
    "---",
    "title: DNS",
    "description: Nombres",
    "ver: [red/vpn]",
    "maquinas: [nas]",
    "---",
    "",
    "## Zonas",
    "",
    "[roto](falta.mdx)",
  ].join("\n"),
  "docs/red/vpn.mdx": "---\ntitle: VPN\ndescription: Túnel\norder: 1\n---\n",
  "docs/red/img/zonas.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
  "docs/red/notas.txt": "texto",
}

function inClone(repository: StoredRepository, files: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(files).map(([file, text]) => [
      `${repository.id}/${file}`,
      text,
    ])
  )
}

/** A docs handler over clones of `repositories`, holding `files`. */
async function setup(
  repositories: StoredRepository[],
  files: Record<string, string>,
  shares: Record<string, SharedRepositories> = {}
) {
  const root = await createContentFolder(files)
  cleanups.push(root.remove)
  const store = memoryRepositoryStore(repositories, shares)
  const reader = createContentReader({
    cloneRoot: root.root,
    repositories: store,
    resolveSource: (stored) => gitSourceOf(stored, "/nonexistent/hosted"),
    logger: { info: mock(() => {}), warn: mock(() => {}) },
  })
  return {
    root,
    reader,
    handler: createDocsHandler({ reader, repositories: store }),
  }
}

describe("docs.nav", () => {
  test("lists every repository with its config and tree, and one without content as unavailable", async () => {
    const { handler } = await setup([acme, trabajo], inClone(acme, SITE))
    const { repositories } = await handler.nav({ context: userContext() })
    expect(repositories.map((repository) => repository.slug)).toEqual([
      "acme",
      "trabajo",
    ])
    const [first, second] = repositories
    expect(first).toMatchObject({
      name: "Acme",
      title: "Knowhow",
      description: "La red de Acme",
      available: true,
      home: { path: "", href: "/acme", title: "Inicio" },
    })
    expect(first?.nodes.map((node) => node.title)).toEqual(["Red", "Catálogo"])
    expect(first?.nodes[0]).toEqual({
      kind: "section",
      path: "red",
      href: "/acme/red",
      title: "Red",
      description: "La red",
      icon: null,
      children: [
        {
          kind: "page",
          path: "red/vpn",
          href: "/acme/red/vpn",
          title: "VPN",
          description: "Túnel",
          icon: null,
        },
        {
          kind: "page",
          path: "red/dns",
          href: "/acme/red/dns",
          title: "DNS",
          description: "Nombres",
          icon: null,
        },
      ],
    })
    expect(second).toEqual({
      slug: "trabajo",
      name: "Trabajo",
      title: null,
      description: null,
      available: false,
      sharedBy: null,
      home: null,
      nodes: [],
    })
  })
})

describe("docs.page", () => {
  test("the header carries updated and the file's last commit as edited, independently", async () => {
    const remote = await createContentRemote(
      {
        ...SITE,
        "docs/red/vpn.mdx":
          "---\ntitle: VPN\ndescription: Túnel\nupdated: 2026-01-10\n---\n",
      },
      "2026-10-14T09:00:00+02:00"
    )
    cleanups.push(remote.remove)
    const synced = { ...acme, url: remote.url }
    const { reader, handler } = await setup([synced], {})
    await reader.sync(synced)

    const vpn = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "red/vpn" },
    })
    expect(vpn.header.updated).toBe("2026-01-10")
    expect(vpn.header.edited).toBe("2026-10-14")
    const dns = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(dns.header.updated).toBeNull()
    expect(dns.header.edited).toBe("2026-10-14")
  })

  test("a page carries its header, tree, headings, links and its header fields with their labels and routes", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const page = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.repository).toEqual({ slug: "acme", name: "Acme" })
    expect(page.href).toBe("/acme/red/dns")
    expect(page.header).toEqual({
      title: "DNS",
      description: "Nombres",
      icon: null,
      updated: null,
      edited: null,
      fields: [
        {
          name: "ver",
          label: "Ver también",
          values: [{ text: "VPN", href: "/acme/red/vpn" }],
        },
        {
          name: "maquinas",
          label: "maquinas",
          values: [{ text: "nas", href: "/acme/catalog/maquinas/nas" }],
        },
      ],
    })
    expect(page.headings).toEqual([{ depth: 2, id: "zonas", text: "Zonas" }])
    expect(page.breadcrumbs).toEqual([
      { path: "red", href: "/acme/red", title: "Red" },
    ])
    expect(page.previous).toEqual({
      path: "red/vpn",
      href: "/acme/red/vpn",
      title: "VPN",
    })
    expect(page.next).toBeNull()
    expect(page.tree?.children[0]).toEqual({
      type: "element",
      tagName: "h2",
      properties: { id: "zonas" },
      children: [{ type: "text", value: "Zonas" }],
    })
  })

  test("a contract 1 repository gives the same header, its keys read in Spanish", async () => {
    const spanish = {
      ...SITE,
      "doc.config.yaml": [
        "nombre: Knowhow",
        "descripcion: La red de Acme",
        'plataforma: "1"',
        "cabecera:",
        "  ver:",
        "    tipo: lista",
        "    opcional: true",
        "    etiqueta: Ver también",
        "    de: { tipo: ficha }",
      ].join("\n"),
      "catalog/ubicaciones/_type.yaml":
        "nombre: Ubicación\nplural: Ubicaciones\ncampos:\n  name: { tipo: texto }\n",
      "catalog/maquinas/_type.yaml": [
        "nombre: Máquina",
        "plural: Máquinas",
        "campos:",
        "  ip: { tipo: ip }",
        "  ubicacion: { tipo: ref, a: ubicaciones }",
        "  ficha: { tipo: ficha, opcional: true }",
      ].join("\n"),
      "docs/index.mdx": "---\ntitulo: Inicio\ndescripcion: Portada\n---\n",
      "docs/red/index.mdx": "---\ntitulo: Red\ndescripcion: La red\n---\n",
      "docs/red/dns.mdx": [
        "---",
        "titulo: DNS",
        "descripcion: Nombres",
        "actualizado: 2026-01-10",
        "ver: [red/vpn]",
        "---",
      ].join("\n"),
      "docs/red/vpn.mdx":
        "---\ntitulo: VPN\ndescripcion: Túnel\norden: 1\n---\n",
    }
    const { handler } = await setup([acme], inClone(acme, spanish))
    const page = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.header).toEqual({
      title: "DNS",
      description: "Nombres",
      icon: null,
      updated: "2026-01-10",
      edited: null,
      fields: [
        {
          name: "ver",
          label: "Ver también",
          values: [{ text: "VPN", href: "/acme/red/vpn" }],
        },
      ],
    })
    expect(page.previous?.title).toBe("VPN")
  })

  test("admins get the page's problems", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const page = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.hasProblems).toBe(true)
    expect(page.problems).toEqual([
      {
        file: "docs/red/dns.mdx",
        line: 10,
        message: "Enlace roto: falta.mdx no es ninguna ficha",
      },
    ])
  })

  test("other users only learn that the page has problems", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const page = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.hasProblems).toBe(true)
    expect(page.problems).toEqual([])
  })

  test("the empty path is the home and a section lists its pages", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const home = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "" },
    })
    expect(home.header.title).toBe("Inicio")
    const red = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "red" },
    })
    expect(red.children.map((child) => child.title)).toEqual(["VPN", "DNS"])
  })

  test("an unknown repository, one without content and a missing page are NOT_FOUND", async () => {
    const { handler } = await setup([acme, trabajo], inClone(acme, SITE))
    const context = userContext()
    await expectErrorCode(
      handler.page({ context, input: { repository: "nadie", path: "" } }),
      "NOT_FOUND"
    )
    await expectErrorCode(
      handler.page({ context, input: { repository: "trabajo", path: "" } }),
      "NOT_FOUND"
    )
    await expectErrorCode(
      handler.page({ context, input: { repository: "acme", path: "red/no" } }),
      "NOT_FOUND"
    )
  })
})

describe("docs.page styles", () => {
  test("every page of a repository with styles/ carries its cleaned stylesheet", async () => {
    const { handler } = await setup(
      [acme],
      inClone(acme, {
        ...SITE,
        "styles/theme.css": ":root { --primary: red }",
        "styles/page.css":
          "@import 'x.css';\n.a { background: url(../docs/red/img/zonas.svg) }",
      })
    )
    const expected =
      ":root{--primary:red}\n.a{background:url(/api/v1/docs/acme/files/red/img/zonas.svg)}"
    const dns = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    const home = await handler.page({
      context: adminContext(),
      input: { repository: "acme", path: "" },
    })
    expect(dns.styles).toBe(expected)
    expect(home.styles).toBe(expected)
    expect(home.problems.map((problem) => problem.file)).toContain(
      "styles/page.css"
    )
  })

  test("a repository without styles/ gives null styles", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const page = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.styles).toBeNull()
  })
})

describe("docs with menu.yaml and the catalog", () => {
  const MENU =
    "sections:\n  - title: Infra\n    icon: network\n    pages: [red, catalog]\n"

  test("the navigation is the menu's groups and breadcrumbs carry the group without a link", async () => {
    const { handler } = await setup(
      [acme],
      inClone(acme, { ...SITE, "menu.yaml": MENU })
    )
    const { repositories } = await handler.nav({ context: userContext() })
    const [group] = repositories[0]?.nodes ?? []
    expect(group).toMatchObject({
      kind: "group",
      title: "Infra",
      icon: "network",
      description: "",
    })
    const page = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "red/dns" },
    })
    expect(page.breadcrumbs).toEqual([
      { path: null, href: null, title: "Infra" },
      { path: "red", href: "/acme/red", title: "Red" },
    ])
  })

  test("the generated catalog pages are served like pages", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const nas = await handler.page({
      context: userContext(),
      input: { repository: "acme", path: "catalog/maquinas/nas" },
    })
    expect(nas.source).toBe("generated")
    expect(nas.href).toBe("/acme/catalog/maquinas/nas")
    expect(nas.header.title).toBe("nas")
    expect(nas.previous).toBeNull()
    expect(nas.tree).not.toBeNull()
    expect(nas.breadcrumbs.map((crumb) => crumb.href)).toEqual([
      "/acme/catalog",
      "/acme/catalog/maquinas",
    ])
  })

  test("an unknown entity or type of the catalog is NOT_FOUND", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const context = userContext()
    for (const path of ["catalog/maquinas/old-01", "catalog/servidores"]) {
      await expectErrorCode(
        handler.page({ context, input: { repository: "acme", path } }),
        "NOT_FOUND"
      )
    }
  })
})

describe("docs.file", () => {
  function contextWithHeaders() {
    return { ...userContext(), resHeaders: new Headers() }
  }

  test("an SVG comes with its type, nosniff and a content security policy", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const context = contextWithHeaders()
    const file = await handler.file({
      context,
      input: { repository: "acme", path: "red/img/zonas.svg" },
    })
    expect(file.type).toBe("image/svg+xml")
    expect(await file.text()).toContain("<svg")
    expect(context.resHeaders.get("X-Content-Type-Options")).toBe("nosniff")
    expect(context.resHeaders.get("Content-Security-Policy")).toContain(
      "sandbox"
    )
  })

  test("a file that isn't an image, a missing one or an unknown repository is NOT_FOUND", async () => {
    const { handler } = await setup([acme], inClone(acme, SITE))
    const context = contextWithHeaders()
    for (const input of [
      { repository: "acme", path: "red/notas.txt" },
      { repository: "acme", path: "red/img/no.png" },
      { repository: "nadie", path: "red/img/zonas.svg" },
    ]) {
      await expectErrorCode(handler.file({ context, input }), "NOT_FOUND")
    }
  })

  test("nothing outside docs/ is read, through a symlink either", async () => {
    const { handler, root } = await setup(
      [acme],
      inClone(acme, { ...SITE, "secret.png": "secreto" })
    )
    await symlink(
      path.join(root.root, acme.id, "secret.png"),
      path.join(root.root, acme.id, "docs/red/fuga.png")
    )
    await expectErrorCode(
      handler.file({
        context: contextWithHeaders(),
        input: { repository: "acme", path: "red/fuga.png" },
      }),
      "NOT_FOUND"
    )
  })
})

describe("docs.file with a content folder", () => {
  const sub = { ...acme, contentPath: "docs" }
  const files = Object.fromEntries(
    Object.entries(SITE).map(([file, text]) => [`docs/${file}`, text])
  )

  test("an image is read under the content root's docs/", async () => {
    const { handler } = await setup([sub], inClone(sub, files))
    const file = await handler.file({
      context: userContext(),
      input: { repository: "acme", path: "red/img/zonas.svg" },
    })
    expect(file.type).toBe("image/svg+xml")
  })

  test("the docs/ of the repository's root is not the content's", async () => {
    const { handler } = await setup(
      [sub],
      inClone(sub, {
        "docs/red/img/zonas.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
      })
    )
    await expectErrorCode(
      handler.file({
        context: userContext(),
        input: { repository: "acme", path: "red/img/zonas.svg" },
      }),
      "NOT_FOUND"
    )
  })

  test("a content folder that is missing is NOT_FOUND", async () => {
    const { handler } = await setup([sub], inClone(acme, {}))
    await expectErrorCode(
      handler.file({
        context: userContext(),
        input: { repository: "acme", path: "red/img/zonas.svg" },
      }),
      "NOT_FOUND"
    )
  })
})

describe("docs.search", () => {
  const ACME: Record<string, string> = {
    ...CONTENT_SITE,
    "docs/red/index.mdx": "---\ntitle: Red\ndescription: La red\n---\n",
    "docs/red/dns.mdx": [
      "---",
      "title: DNS",
      "description: Nombres",
      "---",
      "",
      "Servidor de Acme.",
      "",
      "## Resolución inversa",
      "",
      "La consulta inversa da el nombre de una IP.",
    ].join("\n"),
  }
  const TRABAJO: Record<string, string> = {
    ...CONTENT_SITE,
    "docs/dns.mdx": "---\ntitle: DNS de la oficina\ndescription: Zonas\n---\n",
  }

  function search(query: string, repository?: string, limit = 10) {
    return docsInput.search.parse({ query, repository, limit })
  }

  async function bothRepositories() {
    return setup([acme, trabajo], {
      ...inClone(acme, ACME),
      ...inClone(trabajo, TRABAJO),
    })
  }

  test("a named repository is the only one searched", async () => {
    const { handler } = await bothRepositories()
    const answer = await handler.search({
      context: userContext(),
      input: search("dns", "acme"),
    })
    expect(answer.allRepositories).toBe(false)
    expect(answer.results.map((result) => result.repository.slug)).toEqual([
      "acme",
    ])
  })

  test("without a repository, or with one that names none, every readable repository is searched together", async () => {
    const { handler } = await bothRepositories()
    for (const repository of [undefined, "nadie"]) {
      const answer = await handler.search({
        context: userContext(),
        input: search("dns", repository),
      })
      expect(answer.allRepositories).toBe(true)
      const slugs = new Set(
        answer.results.map((result) => result.repository.slug)
      )
      expect([...slugs].sort()).toEqual(["acme", "trabajo"])
    }
  })

  test("a repository without content is skipped", async () => {
    const { handler } = await setup([acme, trabajo], inClone(acme, ACME))
    const answer = await handler.search({
      context: userContext(),
      input: search("dns"),
    })
    expect(answer.allRepositories).toBe(false)
    expect(answer.results.map((result) => result.repository.slug)).toEqual([
      "acme",
    ])
  })

  test("a body match carries its excerpt and a route to its section", async () => {
    const { handler } = await setup([acme], inClone(acme, ACME))
    const [result] = (
      await handler.search({
        context: userContext(),
        input: search("consulta"),
      })
    ).results
    expect(result).toEqual({
      repository: { slug: "acme", name: "Acme" },
      path: "red/dns",
      href: "/acme/red/dns#resolución-inversa",
      title: "DNS",
      description: "Nombres",
      trail: ["Red"],
      excerpt: {
        text: "La consulta inversa da el nombre de una IP.",
        highlights: [{ start: 3, end: 11 }],
      },
      sections: [],
      terms: ["consulta"],
      missing: [],
    })
  })

  test("extra sections route to their headings", async () => {
    const { handler } = await setup(
      [acme],
      inClone(acme, {
        ...ACME,
        "docs/red/dns.mdx": [
          "---",
          "title: DNS",
          "description: Nombres",
          "---",
          "",
          "## Zonas",
          "",
          "La caché de zonas guarda cada ttl.",
          "",
          "## Rendimiento",
          "",
          "Una caché caliente.",
        ].join("\n"),
      })
    )
    const [result] = (
      await handler.search({
        context: userContext(),
        input: search("caché ttl"),
      })
    ).results
    expect(result?.href).toBe("/acme/red/dns#zonas")
    expect(result?.sections.map((section) => section.href)).toEqual([
      "/acme/red/dns#rendimiento",
    ])
  })

  test("a partial answer names the words each page lacks", async () => {
    const { handler } = await setup([acme], inClone(acme, ACME))
    const answer = await handler.search({
      context: userContext(),
      input: search("consulta zigbee"),
    })
    expect(answer.partial).toBe(true)
    expect(
      answer.results.map((result) => [result.title, result.missing])
    ).toEqual([["DNS", ["zigbee"]]])
  })

  test("matching entities come apart, with their catalog route", async () => {
    const { handler } = await setup([acme], inClone(acme, ACME))
    const answer = await handler.search({
      context: userContext(),
      input: search("nas"),
    })
    expect(answer.entities).toEqual([
      {
        repository: { slug: "acme", name: "Acme" },
        type: { id: "maquinas", plural: "Máquinas" },
        id: "nas",
        label: "nas",
        href: "/acme/catalog/maquinas/nas",
        exact: true,
      },
    ])
  })

  test("at most five entities, whatever the page limit", async () => {
    const machines = Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [
        `catalog/maquinas/equipo${i}.yaml`,
        `ip: 10.0.0.${i}\nubicacion: acme\n`,
      ])
    )
    const pages = Object.fromEntries(
      Array.from({ length: 3 }, (_, i) => [
        `docs/equipo${i}.mdx`,
        `---\ntitle: Equipo ${i}\ndescription: Uno\n---\n`,
      ])
    )
    const { handler } = await setup(
      [acme],
      inClone(acme, { ...ACME, ...machines, ...pages })
    )
    const answer = await handler.search({
      context: userContext(),
      input: search("equipo", undefined, 10),
    })
    // The three pages and the type page, whose table lists the machines.
    expect(answer.results.map((result) => result.title).sort()).toEqual([
      "Equipo 0",
      "Equipo 1",
      "Equipo 2",
      "Máquinas",
    ])
    expect(answer.entities).toHaveLength(5)
  })

  test("a title match routes to the page with no excerpt", async () => {
    const { handler } = await setup([acme], inClone(acme, ACME))
    const [result] = (
      await handler.search({ context: userContext(), input: search("dns") })
    ).results
    expect(result?.href).toBe("/acme/red/dns")
    expect(result?.excerpt).toBeNull()
  })

  test("the home routes to the repository", async () => {
    const { handler } = await setup([acme], inClone(acme, ACME))
    const [result] = (
      await handler.search({ context: userContext(), input: search("inicio") })
    ).results
    expect(result?.href).toBe("/acme")
  })

  test("results are cut to the limit, the most relevant first", async () => {
    const { handler } = await bothRepositories()
    const answer = await handler.search({
      context: userContext(),
      input: search("dns", undefined, 1),
    })
    expect(answer.results).toHaveLength(1)
    expect(answer.results[0]?.title).toBe("DNS")
  })

  test("a sync that changes a page is found by the next search", async () => {
    const before = await createContentRemote(ACME)
    const after = await createContentRemote({
      ...ACME,
      "docs/red/dns.mdx":
        "---\ntitle: DNS\ndescription: Nombres\n---\n\nAhora con pihole.\n",
    })
    cleanups.push(before.remove, after.remove)
    const first = { ...acme, url: before.url }
    const { reader, handler } = await setup([first], {})
    await reader.sync(first)
    expect(
      (
        await handler.search({
          context: userContext(),
          input: search("pihole"),
        })
      ).results
    ).toEqual([])

    await reader.sync({ ...acme, url: after.url })
    const answer = await handler.search({
      context: userContext(),
      input: search("pihole"),
    })
    expect(answer.results.map((result) => result.title)).toEqual(["DNS"])
  })
})

describe("docs input", () => {
  test("a search needs two characters and caps the limit at 20", () => {
    expect(docsInput.search.safeParse({ query: " d " }).success).toBe(false)
    expect(
      docsInput.search.safeParse({ query: "dns", limit: 21 }).success
    ).toBe(false)
    expect(docsInput.search.parse({ query: "dns" }).limit).toBe(10)
  })

  test("a path that climbs out of docs/ is refused before the handler runs", () => {
    expect(
      docsInput.file.safeParse({
        repository: "acme",
        path: "../doc.config.yaml",
      }).success
    ).toBe(false)
    expect(
      docsInput.page.safeParse({ repository: "acme", path: "red/../.." })
        .success
    ).toBe(false)
  })
})

describe("docs of a user's repository", () => {
  const apuntes = storedRepository({
    id: "repo-apuntes",
    slug: "apuntes",
    name: "Apuntes",
    ownerId: "user-id",
  })
  const strangerContext = adminContext()

  async function withPrivateRepository() {
    return setup([acme, apuntes], {
      ...inClone(acme, SITE),
      ...inClone(apuntes, SITE),
    })
  }

  test("the owner's navigation lists it beside the platform's", async () => {
    const { handler } = await withPrivateRepository()
    const { repositories } = await handler.nav({ context: userContext() })
    expect(
      repositories.map((repository) => repository.slug).toSorted()
    ).toEqual(["acme", "apuntes"])
  })

  test("another user's navigation does not list it, an admin's included", async () => {
    const { handler } = await withPrivateRepository()
    const { repositories } = await handler.nav({ context: strangerContext })
    expect(repositories.map((repository) => repository.slug)).toEqual(["acme"])
  })

  test("a page of someone else's repository is NOT_FOUND", async () => {
    const { handler } = await withPrivateRepository()
    await expectErrorCode(
      handler.page({
        context: strangerContext,
        input: { repository: "apuntes", path: "red/dns" },
      }),
      "NOT_FOUND"
    )
    const own = await handler.page({
      context: userContext(),
      input: { repository: "apuntes", path: "red/dns" },
    })
    expect(own.repository.slug).toBe("apuntes")
  })

  test("an image of someone else's repository is NOT_FOUND", async () => {
    const { handler } = await withPrivateRepository()
    await expectErrorCode(
      handler.file({
        context: strangerContext,
        input: { repository: "apuntes", path: "red/img/zonas.svg" },
      }),
      "NOT_FOUND"
    )
  })

  test("search finds its pages for the owner only", async () => {
    const { handler } = await withPrivateRepository()
    const input = docsInput.search.parse({ query: "dns" })
    const owner = await handler.search({ context: userContext(), input })
    const stranger = await handler.search({ context: strangerContext, input })
    const slugs = (answer: typeof owner) =>
      answer.results.map((result) => result.repository.slug)
    expect(slugs(owner)).toContain("apuntes")
    expect(slugs(stranger)).not.toContain("apuntes")
  })

  test("search finds its entities for the owner only, once it is indexed", async () => {
    const { handler } = await withPrivateRepository()
    const input = docsInput.search.parse({ query: "nas" })
    const owner = await handler.search({ context: userContext(), input })
    const stranger = await handler.search({ context: strangerContext, input })
    const slugs = (answer: typeof owner) =>
      answer.entities.map((entity) => entity.repository.slug)
    expect(slugs(owner)).toContain("apuntes")
    expect(slugs(stranger)).not.toContain("apuntes")
  })
})

describe("docs of a repository shared through an organization", () => {
  const apuntes = storedRepository({
    id: "repo-apuntes",
    slug: "apuntes",
    name: "Apuntes",
    ownerId: "ana",
  })

  async function withSharedRepository() {
    return setup(
      [acme, apuntes],
      { ...inClone(acme, SITE), ...inClone(apuntes, SITE) },
      { "user-id": new Map([["repo-apuntes", "Equipo docs"]]) }
    )
  }

  test("a member's navigation lists it with the organization it comes from", async () => {
    const { handler } = await withSharedRepository()
    const { repositories } = await handler.nav({ context: userContext() })
    const sharedBy = Object.fromEntries(
      repositories.map((repository) => [repository.slug, repository.sharedBy])
    )
    expect(sharedBy).toEqual({ apuntes: "Equipo docs", acme: null })
  })

  test("a member reads its pages, and someone outside gets NOT_FOUND", async () => {
    const { handler } = await withSharedRepository()
    const page = await handler.page({
      context: userContext(),
      input: { repository: "apuntes", path: "red/dns" },
    })
    expect(page.repository.slug).toBe("apuntes")
    await expectErrorCode(
      handler.page({
        context: adminContext(),
        input: { repository: "apuntes", path: "red/dns" },
      }),
      "NOT_FOUND"
    )
  })
})
