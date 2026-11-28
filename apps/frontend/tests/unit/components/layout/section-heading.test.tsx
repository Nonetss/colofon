import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { SectionHeading } from "@/components/shared/layout/section-heading"

afterEach(() => {
  cleanup()
})

describe("SectionHeading", () => {
  test("shows the count when given, a zero included", () => {
    render(<SectionHeading title="Claves" count={0} />)
    expect(screen.getByRole("heading").textContent).toBe("Claves (0)")
    cleanup()

    render(<SectionHeading title="Claves" />)
    expect(screen.getByRole("heading").textContent).toBe("Claves")
  })

  test("wraps the heading only for an action or a class name", () => {
    const bare = render(<SectionHeading title="Claves" />)
    expect(bare.container.firstElementChild?.tagName).toBe("H2")
    cleanup()

    const classed = render(<SectionHeading title="Claves" className="mt-4" />)
    expect(classed.container.firstElementChild?.tagName).toBe("DIV")
    expect(classed.container.firstElementChild?.className).toBe("mt-4")
    cleanup()

    render(
      <SectionHeading
        title="Claves"
        action={<button type="button">Nueva</button>}
      />
    )
    expect(screen.getByRole("button", { name: "Nueva" })).toBeDefined()
  })
})
