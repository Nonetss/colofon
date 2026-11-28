import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { ApiKeyCreatedDialog } from "@/features/api-keys/manage/components/api-key-created-dialog"

afterEach(() => {
  cleanup()
})

describe("ApiKeyCreatedDialog", () => {
  test("shows the key and how to connect an agent with it", () => {
    render(
      <ApiKeyCreatedDialog open onOpenChange={() => {}} fullKey="sk_abc" />
    )

    expect(screen.getByDisplayValue("sk_abc")).toBeDefined()
    expect(screen.getByText("Conecta tu IA")).toBeDefined()
    expect(screen.getByRole("tab", { name: "Claude Code" })).toBeDefined()
  })

  test("shows neither without a key", () => {
    render(<ApiKeyCreatedDialog open onOpenChange={() => {}} fullKey={null} />)

    expect(screen.queryByText("Clave")).toBeNull()
    expect(screen.queryByText("Conecta tu IA")).toBeNull()
  })
})
