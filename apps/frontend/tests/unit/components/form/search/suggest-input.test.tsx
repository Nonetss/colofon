import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { SuggestInput } from "@/components/shared/form/search/suggest-input"

function renderInput() {
  render(
    <>
      <SuggestInput
        id="host"
        ariaLabel="Equipo"
        value="ga"
        onValueChange={() => {}}
        suggestions={[{ key: "1", value: "gateway", label: "gateway" }]}
      />
      <p>fuera</p>
    </>
  )
  const input = screen.getByRole("combobox", { name: "Equipo" })
  fireEvent.focus(input)
  fireEvent.change(input, { target: { value: "gat" } })
  return input
}

afterEach(() => {
  cleanup()
})

describe("SuggestInput", () => {
  test("closes on a press outside and stays open on one inside", () => {
    const input = renderInput()
    expect(input.getAttribute("aria-expanded")).toBe("true")

    fireEvent.pointerDown(input)
    expect(input.getAttribute("aria-expanded")).toBe("true")

    fireEvent.pointerDown(screen.getByText("fuera"))
    expect(input.getAttribute("aria-expanded")).toBe("false")
  })
})
