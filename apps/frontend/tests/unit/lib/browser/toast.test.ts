import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { toast } from "sonner"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/browser/toast"

const cases = [
  { name: "notifySuccess", notify: notifySuccess, method: "success" },
  { name: "notifyError", notify: notifyError, method: "error" },
  { name: "notifyInfo", notify: notifyInfo, method: "info" },
] as const

const spies: { mockRestore: () => void }[] = []

afterEach(() => {
  for (const spy of spies.splice(0)) spy.mockRestore()
})

describe.each(cases)("$name", ({ notify, method }) => {
  test("passes the description along", () => {
    const spy = spyOn(toast, method).mockImplementation(() => 1)
    spies.push(spy)

    notify("Título", "Detalle")

    expect(spy.mock.calls).toEqual([["Título", { description: "Detalle" }]])
  })

  test("sends no options without a description or with an empty one", () => {
    const spy = spyOn(toast, method).mockImplementation(() => 1)
    spies.push(spy)

    notify("Título")
    notify("Título", "")

    expect(spy.mock.calls).toEqual([
      ["Título", undefined],
      ["Título", undefined],
    ])
  })
})
