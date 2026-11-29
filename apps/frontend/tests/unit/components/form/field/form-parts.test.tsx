import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import {
  FieldError,
  FormSection,
  invalid,
} from "@/components/shared/form/field/form-parts"

afterEach(() => {
  cleanup()
})

describe("form parts", () => {
  test("FieldError shows its message as an alert, and nothing without one", () => {
    const { container } = render(<FieldError message={undefined} />)
    expect(container.textContent).toBe("")

    render(<FieldError message="Escribe el nombre" />)
    expect(screen.getByRole("alert").textContent).toBe("Escribe el nombre")
  })

  test("invalid marks a field only when it has an error", () => {
    expect(invalid(undefined)).toBeUndefined()
    expect(invalid("mal")).toBe(true)
  })

  test("FormSection titles its block", () => {
    render(
      <FormSection title="Identidad">
        <p>campo</p>
      </FormSection>
    )
    expect(screen.getByRole("heading", { name: "Identidad" })).toBeDefined()
    expect(screen.getByText("campo")).toBeDefined()
  })
})
