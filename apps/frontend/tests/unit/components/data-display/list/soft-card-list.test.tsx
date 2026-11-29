import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { SoftCardList } from "@/components/shared/data-display/list/soft-card-list"

afterEach(() => {
  cleanup()
})

describe("SoftCardList", () => {
  test("is a list with its attributes when asked for one", () => {
    render(
      <SoftCardList as="ul" aria-label="Claves">
        <li>una</li>
      </SoftCardList>
    )

    const list = screen.getByRole("list", { name: "Claves" })
    expect(list.tagName).toBe("UL")
    expect(list.getAttribute("as")).toBeNull()
  })

  test("is a div by default", () => {
    render(<SoftCardList data-testid="box">una</SoftCardList>)

    expect(screen.getByTestId("box").tagName).toBe("DIV")
  })
})
