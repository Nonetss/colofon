import { describe, expect, test } from "bun:test"
import {
  inScope,
  isGoneRepository,
  readScopeCookie,
  resolveScope,
  scopeAfterVisit,
  scopeCookie,
  scopeToStore,
} from "@/features/docs/shared/model/scope"

const SLUGS = ["acme", "trabajo"]

describe("resolveScope", () => {
  test("a remembered repository that exists is the scope", () => {
    expect(resolveScope("trabajo", SLUGS)).toEqual({
      kind: "repository",
      slug: "trabajo",
    })
  })

  test("todos, nothing stored or a repository that no longer exists is Todos", () => {
    expect(resolveScope("todos", SLUGS)).toEqual({ kind: "all" })
    expect(resolveScope(undefined, SLUGS)).toEqual({ kind: "all" })
    expect(resolveScope("borrado", SLUGS)).toEqual({ kind: "all" })
  })

  test("with a single repository the scope is that one, whatever is stored", () => {
    expect(resolveScope("todos", ["acme"])).toEqual({
      kind: "repository",
      slug: "acme",
    })
  })

  test("without repositories the scope is Todos", () => {
    expect(resolveScope("acme", [])).toEqual({ kind: "all" })
  })
})

describe("scopeAfterVisit", () => {
  test("opening a page of another repository moves a single scope there", () => {
    expect(
      scopeAfterVisit({ kind: "repository", slug: "acme" }, "trabajo")
    ).toEqual({ kind: "repository", slug: "trabajo" })
  })

  test("Todos stays Todos", () => {
    expect(scopeAfterVisit({ kind: "all" }, "trabajo")).toEqual({
      kind: "all",
    })
  })
})

describe("scopeToStore", () => {
  test("a page of another repository stores that repository", () => {
    expect(scopeToStore("acme", SLUGS, "trabajo")).toBe("trabajo")
  })

  test("nothing is stored when the scope already says so, or stays Todos", () => {
    expect(scopeToStore("acme", SLUGS, "acme")).toBeUndefined()
    expect(scopeToStore("todos", SLUGS, "acme")).toBeUndefined()
  })

  test("a first visit without a cookie stores Todos", () => {
    expect(scopeToStore(undefined, SLUGS, "acme")).toBe("todos")
  })

  test("with a single repository nothing is stored", () => {
    expect(scopeToStore(undefined, ["acme"], "acme")).toBeUndefined()
  })
})

describe("inScope", () => {
  test("Todos shows every repository and a single scope only its own", () => {
    expect(inScope({ kind: "all" }, "acme")).toBe(true)
    expect(inScope({ kind: "repository", slug: "acme" }, "acme")).toBe(true)
    expect(inScope({ kind: "repository", slug: "acme" }, "trabajo")).toBe(false)
  })
})

describe("scope cookie", () => {
  test("a stored scope is read back from a cookie header", () => {
    const stored = scopeCookie({ kind: "repository", slug: "acme" })
    expect(stored).toStartWith("docs_scope=acme;")
    expect(stored).toContain("Path=/")
    expect(stored).toContain("SameSite=Lax")
    expect(readScopeCookie("a=1; docs_scope=acme; b=2")).toBe("acme")
    expect(
      readScopeCookie(scopeCookie({ kind: "all" }).split(";")[0] ?? "")
    ).toBe("todos")
  })

  test("no scope cookie reads as undefined", () => {
    expect(readScopeCookie("a=1")).toBeUndefined()
    expect(readScopeCookie("")).toBeUndefined()
  })
})

describe("isGoneRepository", () => {
  test("a slug that names no repository is a gone one", () => {
    expect(isGoneRepository("unifi", SLUGS)).toBe(true)
    expect(isGoneRepository("mi-repo-2", SLUGS)).toBe(true)
  })

  test("an existing repository is not", () => {
    expect(isGoneRepository("acme", SLUGS)).toBe(false)
  })

  test("what is not shaped like a slug is some other address", () => {
    expect(isGoneRepository("favicon.ico", SLUGS)).toBe(false)
    expect(isGoneRepository("Acme", SLUGS)).toBe(false)
    expect(isGoneRepository("", SLUGS)).toBe(false)
    expect(isGoneRepository(".well-known", SLUGS)).toBe(false)
  })
})
