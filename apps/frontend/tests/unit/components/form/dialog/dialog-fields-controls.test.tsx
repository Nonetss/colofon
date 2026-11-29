import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { useEffect } from "react"
import {
  type DialogFieldDescriptor,
  DialogFields,
} from "@/components/shared/form/dialog/dialog-fields"
import { useDialogForm } from "@/hooks/dialog/use-dialog-form"

type Values = { email: string; notes: string; role: string }

const empty: Values = { email: "", notes: "", role: "editor" }

const fields: DialogFieldDescriptor<Values>[] = [
  { kind: "email", key: "email", label: "Email" },
  { kind: "textarea", key: "notes", label: "Notas", rows: 4 },
  {
    kind: "select",
    key: "role",
    label: "Rol",
    options: [{ value: "editor", label: "Editor" }],
  },
]

function Form({ error }: { error?: string }) {
  const form = useDialogForm(true, empty)
  const { setError } = form
  useEffect(() => {
    if (error !== undefined) setError("email", error)
  }, [error])
  return <DialogFields form={form} fields={fields} />
}

afterEach(() => {
  cleanup()
})

describe("DialogFields controls", () => {
  test("renders the control its descriptor's kind asks for", () => {
    render(<Form />)

    const email = screen.getByLabelText("Email")
    expect(email.tagName).toBe("INPUT")
    expect(email.getAttribute("type")).toBe("email")
    expect(screen.getByLabelText("Notas").tagName).toBe("TEXTAREA")
    expect(screen.getByLabelText("Notas").getAttribute("rows")).toBe("4")
    expect(screen.getByRole("combobox").textContent).toContain("Editor")
    expect(screen.queryByRole("alert")).toBeNull()
    expect(email.getAttribute("aria-invalid")).toBeNull()
  })

  test("a field's error marks its control and describes it", () => {
    render(<Form error="Email no válido" />)

    const email = screen.getByLabelText("Email")
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("Email no válido")
    expect(email.getAttribute("aria-invalid")).toBe("true")
    expect(email.getAttribute("aria-describedby")).toBe(alert.id)
  })
})
