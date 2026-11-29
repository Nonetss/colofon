import { describe, expect, test } from "bun:test"
import { pendingSlugOf } from "@/features/content-repositories/manage/model/draft/pending-slug"
import {
  draftOf,
  withChosenRef,
  withName,
  withSlug,
  withSuggestedRef,
} from "@/features/content-repositories/manage/model/draft/repository-draft"
import { refHint } from "@/features/content-repositories/manage/model/fields/ref-hint"

const repository = {
  name: "Mis apuntes",
  slug: "apuntes",
  ref: "v2",
  path: "docs",
}

const HOSTED_HINT = "Rama que se publica."

describe("draftOf", () => {
  test("a new repository starts empty on main, with no ref chosen", () => {
    expect(draftOf(null)).toEqual({
      name: "",
      slug: "",
      slugTouched: false,
      ref: "main",
      refChosen: false,
      contentPath: "",
    })
  })

  test("an edited repository keeps its values and its ref counts as chosen", () => {
    expect(draftOf(repository)).toEqual({
      name: "Mis apuntes",
      slug: "apuntes",
      slugTouched: false,
      ref: "v2",
      refChosen: true,
      contentPath: "docs",
    })
  })
})

describe("the slug", () => {
  test("follows the name while it hasn't been typed", () => {
    const draft = withName(draftOf(null), "Guía de Redes", false)

    expect(draft.name).toBe("Guía de Redes")
    expect(draft.slug).toBe("guia-de-redes")
  })

  test("stays as typed once the user writes it", () => {
    const typed = withSlug(draftOf(null), "redes")
    const draft = withName(typed, "Guía de Redes", false)

    expect(draft.slug).toBe("redes")
  })

  test("never changes while editing", () => {
    const draft = withName(draftOf(repository), "Otro nombre", true)

    expect(draft.name).toBe("Otro nombre")
    expect(draft.slug).toBe("apuntes")
  })
})

describe("the ref", () => {
  test("picking one marks it as chosen", () => {
    const draft = withChosenRef(draftOf(null), "dev")

    expect(draft).toMatchObject({ ref: "dev", refChosen: true })
  })

  test("the remote's suggestion doesn't count as a choice", () => {
    const draft = withSuggestedRef(draftOf(null), "trunk")

    expect(draft).toMatchObject({ ref: "trunk", refChosen: false })
  })
})

describe("refHint", () => {
  const read = { isError: false, error: null }

  test("a hosted repository says what its own screen says", () => {
    expect(refHint("hosted", read, HOSTED_HINT)).toBe(HOSTED_HINT)
  })

  test("a failed branch read names the reason", () => {
    const failed = { isError: true, error: new Error("sin acceso") }

    expect(refHint("url", failed, HOSTED_HINT)).toBe(
      "No se pudieron leer las ramas (sin acceso); escribe la rama, el tag o el commit."
    )
  })

  test("a failure without a message is an unknown error", () => {
    const failed = { isError: true, error: null }

    expect(refHint("url", failed, HOSTED_HINT)).toContain("error desconocido")
  })

  test("otherwise it explains what a URL source downloads", () => {
    expect(refHint("url", read, HOSTED_HINT)).toBe(
      "Rama, tag o commit que se descarga. Con la URL completa, se elige de una lista."
    )
  })
})

describe("pendingSlugOf", () => {
  const idle = { isPending: false, variables: { slug: "apuntes" } }
  const pending = { isPending: true, variables: { slug: "redes" } }

  test("is the slug of the first pending mutation", () => {
    expect(pendingSlugOf(idle, pending)).toBe("redes")
  })

  test("is null while nothing is pending", () => {
    expect(
      pendingSlugOf(idle, { isPending: false, variables: undefined })
    ).toBeNull()
  })
})
