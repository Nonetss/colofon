import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { UserAvatar } from "@/components/shared/user/user-avatar"

afterEach(() => {
  cleanup()
})

describe("UserAvatar", () => {
  test("is named by the display name, else the email, else Avatar", () => {
    render(<UserAvatar displayName="Ada Lovelace" email="ada@example.com" />)
    expect(screen.getByLabelText("Ada Lovelace")).toBeDefined()
    cleanup()

    render(<UserAvatar displayName={null} email="ada@example.com" />)
    expect(screen.getByLabelText("ada@example.com")).toBeDefined()
    cleanup()

    render(<UserAvatar displayName={undefined} />)
    expect(screen.getByLabelText("Avatar")).toBeDefined()
  })

  test("shows the initials unless given other content", () => {
    render(<UserAvatar displayName="Ada Lovelace" />)
    expect(screen.getByText("AL")).toBeDefined()
    cleanup()

    render(<UserAvatar displayName="Ada Lovelace" fallback="?!" />)
    expect(screen.getByText("?!")).toBeDefined()
  })
})
