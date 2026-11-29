import { afterEach, describe, expect, test } from "bun:test"
import { getStoredThemeMode } from "@/lib/browser/theme"

afterEach(() => {
  localStorage.clear()
})

describe("getStoredThemeMode", () => {
  test("reads a stored explicit mode", () => {
    localStorage.setItem("theme", "light")
    expect(getStoredThemeMode()).toBe("light")
    localStorage.setItem("theme", "dark")
    expect(getStoredThemeMode()).toBe("dark")
  })

  test("falls back to system for a value it does not know", () => {
    localStorage.setItem("theme", "sepia")
    expect(getStoredThemeMode()).toBe("system")
  })
})
