import { afterEach, describe, expect, test } from "bun:test"
import { cleanup, render } from "@testing-library/react"
import { MetadataList } from "@/components/shared/data-display/metadata/metadata-cell"

afterEach(() => {
  cleanup()
})

function gridOf(asDefinitionList: boolean) {
  const { container } = render(
    <MetadataList columns={2} asDefinitionList={asDefinitionList}>
      <span>hijo</span>
    </MetadataList>
  )
  return container.firstElementChild?.firstElementChild
}

describe("MetadataList", () => {
  test("renders its grid as a div or as a definition list", () => {
    const div = gridOf(false)
    expect(div?.tagName).toBe("DIV")
    expect(div?.className).toContain("grid")
    expect(div?.textContent).toBe("hijo")
    cleanup()

    const list = gridOf(true)
    expect(list?.tagName).toBe("DL")
    expect(list?.className).toContain("grid")
    expect(list?.textContent).toBe("hijo")
  })
})
