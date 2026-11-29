import { describe, expect, test } from "bun:test"
import type { DocsSearchEntity } from "@/features/app-shell/authenticated/model/doc-search-entries"
import {
  entityDescription,
  entityKeywords,
  searchItemKeywords,
} from "@/features/app-shell/authenticated/model/search-dialog-items"
import type { SiteNavSearchItem } from "@/lib/navigation/site-nav"

const entity: DocsSearchEntity = {
  repository: { slug: "acme", name: "Acme" },
  type: { id: "maquinas", plural: "Máquinas" },
  id: "nas",
  label: "NAS",
  href: "/acme/catalog/maquinas/nas",
  exact: false,
}

describe("searchItemKeywords", () => {
  test("joins the label, description, section, trail and keywords", () => {
    const item: SiteNavSearchItem = {
      href: "/acme/red/dns",
      label: "DNS",
      description: "Nombres",
      icon: () => null,
      section: "Documentación",
      trail: ["Red"],
      keywords: ["inversa"],
    }
    expect(searchItemKeywords(item)).toEqual([
      "DNS",
      "Nombres",
      "Documentación",
      "Red",
      "inversa",
    ])
  })
})

describe("entityDescription", () => {
  test("shows the type, and the repository when several are searched", () => {
    expect(entityDescription(entity, false)).toBe("Máquinas")
    expect(entityDescription(entity, true)).toBe("Máquinas · Acme")
  })
})

describe("entityKeywords", () => {
  test("keeps the searched words so a field match is not filtered out", () => {
    expect(entityKeywords(entity, ["192", "168"])).toEqual([
      "NAS",
      "nas",
      "Máquinas",
      "Acme",
      "192",
      "168",
    ])
  })
})
