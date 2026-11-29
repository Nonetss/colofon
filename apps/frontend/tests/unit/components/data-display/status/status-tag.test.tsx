import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { StatusTag } from "@/components/shared/data-display/status/status-dot"

afterEach(() => {
  cleanup()
})

describe("StatusTag", () => {
  test("draws a dot only with a tone", () => {
    const { container } = render(<StatusTag>Activo</StatusTag>)
    expect(container.querySelector("[aria-hidden]")).toBeNull()
    cleanup()

    const toned = render(<StatusTag dotTone="primary">Activo</StatusTag>)
    expect(toned.container.querySelector("[aria-hidden]")).not.toBeNull()
  })

  test("becomes a hint trigger only with a title", () => {
    render(<StatusTag>Activo</StatusTag>)
    expect(screen.getByText("Activo").getAttribute("data-slot")).not.toBe(
      "tooltip-trigger"
    )
    cleanup()

    render(<StatusTag title="Motivo">Baneado</StatusTag>)
    expect(screen.getByText("Baneado").getAttribute("data-slot")).toBe(
      "tooltip-trigger"
    )
  })
})
