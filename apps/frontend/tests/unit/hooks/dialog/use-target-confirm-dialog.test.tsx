import { afterEach, describe, expect, mock, test } from "bun:test"
import { act, cleanup, renderHook } from "@testing-library/react"
import { useTargetConfirmDialog } from "@/hooks/dialog/use-target-confirm-dialog"

afterEach(() => {
  cleanup()
})

function render() {
  const description = mock((name: string) => `Se eliminará ${name}`)
  const onConfirm = mock((_name: string) => {})
  const hook = renderHook(() =>
    useTargetConfirmDialog<string>({
      title: "Eliminar",
      description,
      confirmLabel: "Eliminar",
      onConfirm,
    })
  )
  return { ...hook, description, onConfirm }
}

describe("useTargetConfirmDialog", () => {
  test("has no description and confirms nothing without a target", async () => {
    const { result, description, onConfirm } = render()

    expect(result.current.confirmDialogProps.description).toBeUndefined()
    expect(await result.current.confirmDialogProps.onConfirm()).toBe(true)
    expect(description).not.toHaveBeenCalled()
    expect(onConfirm).not.toHaveBeenCalled()
  })

  test("describes the target and confirms with it", async () => {
    const { result, onConfirm } = render()

    act(() => result.current.open("fila"))

    expect(result.current.confirmDialogProps.description).toBe(
      "Se eliminará fila"
    )
    expect(await result.current.confirmDialogProps.onConfirm()).toBe(true)
    expect(onConfirm).toHaveBeenCalledWith("fila")
  })
})
