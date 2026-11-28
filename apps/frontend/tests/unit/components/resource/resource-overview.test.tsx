import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { ResourceOverview } from "@/components/shared/resource/resource-overview"

function renderOverview(framed?: boolean) {
  return render(
    <ResourceOverview
      framed={framed}
      surface="profile-repositories"
      query={{
        data: ["colofon"],
        isPending: false,
        isError: false,
        refetch: () => {},
      }}
      loading="Cargando repositorios..."
      error={{ title: "No se pudieron cargar" }}
    >
      {(rows) => <p>{rows.join(", ")}</p>}
    </ResourceOverview>
  )
}

afterEach(() => {
  cleanup()
})

describe("ResourceOverview", () => {
  test("renders the page's <main> by default", () => {
    renderOverview()

    expect(screen.getByRole("main").textContent).toContain("colofon")
  })

  test("renders no <main> when the page provides the frame", () => {
    renderOverview(false)

    expect(screen.queryByRole("main")).toBeNull()
    expect(screen.getByText("colofon")).toBeDefined()
  })
})
