import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import {
  type DialogFieldDescriptor,
  DialogFields,
} from "@/components/shared/form/dialog/dialog-fields"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

type Values = { name: string; notes: string; admin: boolean }

const empty: Values = { name: "Ada", notes: "hola", admin: true }

const fields: DialogFieldDescriptor<Values>[] = [
  { kind: "text", key: "name", label: "Nombre" },
  { kind: "textarea", key: "notes", label: "Notas" },
  { kind: "checkbox", key: "admin", label: "Rol", description: "Es admin" },
]

function Form() {
  const form = useDialogForm(true, empty)
  return <DialogFields form={form} fields={fields} />
}

function textOf(label: string): string {
  const field = screen.getByLabelText(label)
  if (field instanceof HTMLInputElement) return field.value
  if (field instanceof HTMLTextAreaElement) return field.value
  throw new Error(`${label} is not a text field`)
}

afterEach(() => {
  cleanup()
})

describe("DialogFields", () => {
  test("shows each field's value and writes what is typed", () => {
    render(<Form />)

    expect(textOf("Nombre")).toBe("Ada")
    expect(textOf("Notas")).toBe("hola")
    expect(screen.getByRole("checkbox").getAttribute("aria-checked")).toBe(
      "true"
    )

    fireEvent.change(screen.getByLabelText("Nombre"), {
      target: { value: "Grace" },
    })
    expect(textOf("Nombre")).toBe("Grace")
  })
})
