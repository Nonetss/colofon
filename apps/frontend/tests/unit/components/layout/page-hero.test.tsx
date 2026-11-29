import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { PageHero } from "@/components/shared/layout/page-hero"
import { appSurfaces } from "@/lib/navigation/app-surfaces"

const surface = appSurfaces["profile-secrets"]

afterEach(() => {
  cleanup()
})

describe("PageHero", () => {
  test("takes its title and description from the surface", () => {
    render(<PageHero surface="profile-secrets" />)

    expect(screen.getByRole("heading").textContent).toBe(surface.label)
    expect(screen.getByText(surface.description)).toBeDefined()
  })

  test("a given title and description replace the surface's", () => {
    render(
      <PageHero
        surface="profile-secrets"
        title="Otro título"
        description="Otra descripción"
      />
    )

    expect(screen.getByRole("heading").textContent).toBe("Otro título")
    expect(screen.getByText("Otra descripción")).toBeDefined()
    expect(screen.queryByText(surface.description)).toBeNull()
  })
})
