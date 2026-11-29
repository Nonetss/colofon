import { afterEach, describe, expect, mock, test } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import {
  highlightSource,
  JsonEditor,
} from "@/components/shared/form/input/json-editor"

afterEach(() => {
  cleanup()
})

describe("JsonEditor", () => {
  test("the coloured layer shows the same text as the textarea", () => {
    const value = '{\n  "mcpServers": {}\n}'
    const { container } = render(
      <JsonEditor aria-label="JSON" value={value} onChange={() => {}} />
    )

    expect(screen.getByRole("textbox", { name: "JSON" })).toHaveProperty(
      "value",
      value
    )
    expect(container.querySelector("pre")?.textContent).toBe(value)
  })

  test("colours the JSON with highlighter tokens", () => {
    const { container } = render(
      <JsonEditor aria-label="JSON" value='{"a": 1}' onChange={() => {}} />
    )

    expect(container.querySelectorAll("pre .th-token").length).toBeGreaterThan(
      0
    )
  })

  test("hides the coloured layer from assistive technology", () => {
    const { container } = render(
      <JsonEditor aria-label="JSON" value="{}" onChange={() => {}} />
    )

    expect(container.querySelector("pre")?.getAttribute("aria-hidden")).toBe(
      "true"
    )
  })

  test("reports each edit with the new text", () => {
    const onChange = mock((_: string) => {})
    render(<JsonEditor aria-label="JSON" value="{}" onChange={onChange} />)

    fireEvent.change(screen.getByRole("textbox", { name: "JSON" }), {
      target: { value: '{"a": 1}' },
    })

    expect(onChange).toHaveBeenCalledWith('{"a": 1}')
  })
})

describe("highlightSource", () => {
  test("keeps a trailing empty line visible", () => {
    expect(highlightSource("{}\n")).toBe("{}\n ")
  })

  test("leaves any other text unchanged", () => {
    expect(highlightSource("{}")).toBe("{}")
  })
})
