import { afterEach, describe, expect, mock, test } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"

// The navbar's links reach Astro's client router, which only exists under Astro.
mock.module("astro:transitions/client", () => ({ navigate: () => {} }))

const { ThemeToggle } = await import(
  "@/components/shared/navigation/theme-toggle"
)

afterEach(() => {
  cleanup()
  localStorage.clear()
})

function iconClassOf(item: HTMLElement) {
  return item.querySelector("svg")?.getAttribute("class")
}

describe("ThemeToggle", () => {
  test("marks the current mode's row", () => {
    render(<ThemeToggle />)
    fireEvent.click(screen.getByRole("button", { name: "Cambiar tema" }))

    const current = screen.getByRole("menuitem", { name: /Sistema/ })
    const other = screen.getByRole("menuitem", { name: /Claro/ })

    expect(iconClassOf(current)).toContain("text-primary")
    expect(current.querySelectorAll("svg")).toHaveLength(2)
    expect(iconClassOf(other)).toContain("text-muted-foreground")
    expect(other.querySelectorAll("svg")).toHaveLength(1)
  })
})
