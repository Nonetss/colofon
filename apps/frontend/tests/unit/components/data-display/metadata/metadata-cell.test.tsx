import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render, screen } from "@testing-library/react"
import { MetadataDefinitionList } from "@/components/shared/data-display/metadata/metadata-cell"

type Job = { name: string }

afterEach(() => {
  cleanup()
})

describe("MetadataDefinitionList", () => {
  test("takes an action as a node or as a function of the context", () => {
    render(
      <MetadataDefinitionList<Job>
        columns={2}
        context={{ name: "Nightly" }}
        fields={[
          {
            key: "name",
            label: "Nombre",
            value: (job) => job.name,
            action: (job) => <button type="button">Abrir {job.name}</button>,
          },
          {
            key: "other",
            label: "Otro",
            value: () => "x",
            action: <button type="button">Copiar</button>,
          },
        ]}
      />
    )

    expect(screen.getByRole("button", { name: "Abrir Nightly" })).toBeDefined()
    expect(screen.getByRole("button", { name: "Copiar" })).toBeDefined()
  })
})
