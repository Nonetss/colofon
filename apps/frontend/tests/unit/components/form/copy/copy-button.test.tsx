import { afterEach, describe, expect, test } from "bun:test"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import { CopyButton } from "@/components/shared/form/copy/copy-button"

Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: async () => {} },
})

afterEach(() => {
  cleanup()
})

describe("CopyButton", () => {
  test("says it copied, with its own words when it has them", async () => {
    render(<CopyButton text="abc" label="Copiar clave" />)
    fireEvent.click(screen.getByRole("button", { name: "Copiar clave" }))
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Copiar clave (copiado)" })
      ).toBeDefined()
    )
    cleanup()

    render(<CopyButton text="abc" label="Copiar" copiedLabel="Copiado" />)
    fireEvent.click(screen.getByRole("button", { name: "Copiar" }))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Copiado" })).toBeDefined()
    )
  })
})
