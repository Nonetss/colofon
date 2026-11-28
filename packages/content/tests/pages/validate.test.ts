import { afterEach, describe, expect, test } from "bun:test"
import path from "node:path"
import { type ContentCheck, checkChange, checkContent } from "#pages/validate"
import { createContentDir, VALID_SITE } from "#tests/fixtures/content-dir"

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

async function checkOf(files: Record<string, string>): Promise<ContentCheck> {
  const dir = await createContentDir(files)
  cleanups.push(dir.remove)
  return checkContent(dir.root)
}

const BROKEN_CONFIG = { ...VALID_SITE, "doc.config.yaml": "nombre: 3\n" }

const BROKEN_LINK = {
  ...VALID_SITE,
  "docs/red/dns.mdx": "---\ntitle: DNS\n---\n\n[VPN](vpn.mdx)\n",
}

describe("checking a content folder", () => {
  test("a folder that is not there is neither configured nor valid", async () => {
    const dir = await createContentDir({})
    cleanups.push(dir.remove)

    const check = await checkContent(path.join(dir.root, "no-existe"))

    expect(check).toMatchObject({ configured: false, valid: false })
  })

  test("a broken configuration names its file", async () => {
    const check = await checkOf(BROKEN_CONFIG)

    expect(check).toMatchObject({ configured: true, valid: false })
    expect(check.problems.map(({ file }) => file)).toContain("doc.config.yaml")
  })

  test("a valid site reports page and entity problems", async () => {
    const check = await checkOf({
      ...BROKEN_LINK,
      "catalog/maquinas/mala.yaml": "ip: no-es-una-ip\n",
    })

    expect(check.valid).toBe(true)
    const files = check.problems.map(({ file }) => file)
    expect(files).toContain("docs/red/dns.mdx")
    expect(files).toContain("catalog/maquinas/mala.yaml")
  })
})

describe("checking a change", () => {
  test("refuses breaking a valid site", async () => {
    const change = checkChange(
      await checkOf(VALID_SITE),
      await checkOf(BROKEN_CONFIG)
    )

    expect(change.ok).toBe(false)
  })

  test("refuses a first commit that leaves no site", async () => {
    const change = checkChange(
      await checkOf({}),
      await checkOf({ "docs/index.mdx": "---\ntitle: Inicio\n---\n" })
    )

    expect(change.ok).toBe(false)
  })

  test("lets a broken site be fixed step by step", async () => {
    const change = checkChange(
      await checkOf(BROKEN_CONFIG),
      await checkOf({
        ...BROKEN_CONFIG,
        "docs/red/nueva.mdx": "---\ntitle: Nueva\n---\n",
      })
    )

    expect(change).toEqual({ ok: true, introduced: [] })
  })

  test("returns only the problems the change adds", async () => {
    const before = await checkOf(BROKEN_LINK)
    const after = await checkOf({
      ...BROKEN_LINK,
      "docs/red/dns.mdx":
        "---\ntitle: DNS\n---\n\nTexto nuevo.\n\n[VPN](vpn.mdx)\n\n[Otra](otra.mdx)\n",
    })

    const change = checkChange(before, after)

    expect(change.ok).toBe(true)
    if (!change.ok) return
    expect(change.introduced).toHaveLength(1)
    expect(change.introduced[0]?.message).toContain("otra")
  })

  test("a repeated problem counts as new", async () => {
    const change = checkChange(
      await checkOf(BROKEN_LINK),
      await checkOf({
        ...VALID_SITE,
        "docs/red/dns.mdx":
          "---\ntitle: DNS\n---\n\n[VPN](vpn.mdx)\n\n[VPN](vpn.mdx)\n",
      })
    )

    expect(change.ok && change.introduced).toHaveLength(1)
  })
})
