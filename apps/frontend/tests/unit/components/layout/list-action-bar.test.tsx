import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { ListActionBar } from "@/components/shared/layout/list-action-bar"

afterEach(() => {
  cleanup()
})

describe("ListActionBar", () => {
  test("the filters button counts the active filters", () => {
    render(<ListActionBar filterCount={2} onOpenFilters={() => {}} />)
    expect(screen.getByRole("button", { name: "Filtros · 2" })).toBeDefined()
    cleanup()

    render(<ListActionBar filterCount={0} onOpenFilters={() => {}} />)
    expect(screen.getByRole("button", { name: "Filtros" })).toBeDefined()
  })

  test("starts on screen", () => {
    const { container } = render(
      <ListActionBar filterCount={0} onOpenFilters={() => {}} />
    )
    expect(container.firstElementChild?.className).toContain("translate-y-0")
  })
})
