import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { StateCard } from "@/components/shared/feedback/state-card"

afterEach(() => {
  cleanup()
})

const icon = <span data-testid="icon" />

describe("StateCard", () => {
  test("shows the spinner instead of the icon", () => {
    const { container } = render(
      <StateCard spinner icon={icon} title="Cargando" />
    )

    expect(container.querySelector(".animate-spin")).not.toBeNull()
    expect(screen.queryByTestId("icon")).toBeNull()
  })

  test("shows the icon, the description and the action when given", () => {
    const { container } = render(
      <StateCard
        icon={icon}
        title="Sin datos"
        description="Todavía no hay nada."
        action={<button type="button">Crear</button>}
      />
    )

    expect(container.querySelector(".animate-spin")).toBeNull()
    expect(screen.getByTestId("icon")).toBeDefined()
    expect(screen.getByText("Todavía no hay nada.")).toBeDefined()
    expect(screen.getByRole("button", { name: "Crear" })).toBeDefined()
  })

  test("renders only the title without the rest", () => {
    const { container } = render(<StateCard title="Sin datos" />)

    const card = container.firstElementChild
    expect(card?.children).toHaveLength(1)
    expect(card?.textContent).toBe("Sin datos")
  })
})
