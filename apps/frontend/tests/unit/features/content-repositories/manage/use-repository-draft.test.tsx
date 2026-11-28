import { afterEach, describe, expect, test } from "bun:test"
import { act, cleanup, renderHook } from "@testing-library/react"
import { useRepositoryDraft } from "@/features/content-repositories/manage/hooks/use-repository-draft"

const repository = {
  name: "Mis apuntes",
  slug: "apuntes",
  ref: "v2",
  path: "docs",
}

afterEach(() => {
  cleanup()
})

describe("useRepositoryDraft", () => {
  test("starts from the edited repository when the form opens", () => {
    const { result } = renderHook(() => useRepositoryDraft(true, repository))

    expect(result.current.draft).toMatchObject({
      name: "Mis apuntes",
      ref: "v2",
      refChosen: true,
    })
  })

  test("drops what was typed when the form is opened again", () => {
    const { result, rerender } = renderHook(
      ({ open }) => useRepositoryDraft(open, null),
      { initialProps: { open: true } }
    )
    act(() => result.current.setName("Redes"))
    expect(result.current.draft.slug).toBe("redes")

    rerender({ open: false })
    rerender({ open: true })

    expect(result.current.draft).toMatchObject({ name: "", slug: "" })
  })

  test("keeps the same ref callbacks between renders", () => {
    const { result } = renderHook(() => useRepositoryDraft(true, null))
    const { chooseRef, suggestRef } = result.current

    act(() => result.current.suggestRef("trunk"))

    expect(result.current.chooseRef).toBe(chooseRef)
    expect(result.current.suggestRef).toBe(suggestRef)
    expect(result.current.draft.ref).toBe("trunk")
  })
})
