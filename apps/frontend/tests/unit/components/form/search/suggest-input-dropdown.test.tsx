import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import {
  SuggestInput,
  type SuggestInputItem,
} from "@/components/shared/form/search/suggest-input"

const suggestions: SuggestInputItem[] = [
  { key: "1", value: "gateway", label: "gateway", detail: "10.0.0.1" },
  { key: "2", value: "gate", label: "gate" },
]

function openInput({ isLoading = false }: { isLoading?: boolean } = {}) {
  render(
    <SuggestInput
      id="host"
      ariaLabel="Equipo"
      value="ga"
      onValueChange={() => {}}
      suggestions={suggestions}
      isLoading={isLoading}
    />
  )
  const input = screen.getByRole("combobox", { name: "Equipo" })
  fireEvent.focus(input)
  return input
}

afterEach(() => {
  cleanup()
})

describe("SuggestInput dropdown", () => {
  test("lists the suggestions and follows the arrow keys", () => {
    const input = openInput()
    const [first, second] = screen.getAllByRole("option")

    expect(screen.getByText("10.0.0.1")).toBeDefined()
    expect(input.getAttribute("aria-controls")).toBe(
      screen.getByRole("listbox").id
    )
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id)
    expect(first.className).toContain("bg-accent text-accent-foreground")
    expect(second.className).not.toContain("text-accent-foreground")

    fireEvent.keyDown(input, { key: "ArrowDown" })
    expect(input.getAttribute("aria-activedescendant")).toBe(second.id)
    expect(second.getAttribute("aria-selected")).toBe("true")
  })

  test("says it is searching while the suggestions load", () => {
    openInput({ isLoading: true })

    expect(screen.getByText("Buscando sugerencias…")).toBeDefined()
    expect(screen.queryByRole("option")).toBeNull()
  })

  test("a closed input points at no list", () => {
    render(
      <SuggestInput
        id="host"
        ariaLabel="Equipo"
        value="ga"
        onValueChange={() => {}}
        suggestions={suggestions}
      />
    )
    const input = screen.getByRole("combobox", { name: "Equipo" })

    expect(input.getAttribute("aria-controls")).toBeNull()
    expect(input.getAttribute("aria-activedescendant")).toBeNull()
    expect(screen.queryByRole("listbox")).toBeNull()
  })
})
