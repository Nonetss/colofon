import { describe, expect, test } from "bun:test"
import type { Element, Root } from "hast"
import { bodyMarkdown, pageMarkdown } from "#v1/docs/text/markdown"

function el(
  tagName: string,
  properties: Element["properties"],
  children: Element["children"] = []
): Element {
  return { type: "element", tagName, properties, children }
}

function text(value: string): Element["children"][number] {
  return { type: "text", value }
}

function root(...children: Element[]): Root {
  return { type: "root", children }
}

describe("pageMarkdown", () => {
  test("starts with the title and the description", () => {
    expect(
      pageMarkdown({ title: "DNS", description: "Cómo resuelve", tree: null })
    ).toBe("# DNS\n\nCómo resuelve\n")
  })

  test("leaves out an empty description", () => {
    expect(pageMarkdown({ title: "DNS", description: "", tree: null })).toBe(
      "# DNS\n"
    )
  })

  test("writes the body back as Markdown, links relative", () => {
    const markdown = pageMarkdown({
      title: "Inicio",
      description: "",
      tree: root(
        el("h2", { id: "red" }, [text("Red")]),
        el("ol", {}, [
          el("li", {}, [
            el("strong", {}, [text("Red:")]),
            text(" empieza por "),
            el("a", { href: "/prueba/dns" }, [text("DNS")]),
          ]),
        ]),
        el("pre", {}, [
          el("code", { className: ["language-yaml"] }, [text("a: 1\n")]),
        ])
      ),
    })
    expect(markdown).toBe(
      "# Inicio\n\n## Red\n\n1. **Red:** empieza por [DNS](/prueba/dns)\n\n```yaml\na: 1\n```\n"
    )
  })

  test("writes GFM tables", () => {
    const markdown = pageMarkdown({
      title: "T",
      description: "",
      tree: root(
        el("table", {}, [
          el("thead", {}, [el("tr", {}, [el("th", {}, [text("Nombre")])])]),
          el("tbody", {}, [el("tr", {}, [el("td", {}, [text("dns-01")])])]),
        ])
      ),
    })
    expect(markdown).toContain("| Nombre |")
    expect(markdown).toContain("| dns-01 |")
  })

  test("an entities block becomes its group label and a GFM table", () => {
    const markdown = pageMarkdown({
      title: "T",
      description: "",
      tree: root(
        el("div", { className: ["doc-entities"] }, [
          el("p", { className: ["doc-entities-group"] }, [text("network")]),
          el("table", {}, [
            el("thead", {}, [el("tr", {}, [el("th", {}, [text("name")])])]),
            el("tbody", {}, [
              el("tr", {}, [
                el("td", {}, [
                  el("a", { href: "/acme/network/dns" }, [text("AdGuard")]),
                ]),
              ]),
            ]),
          ]),
        ])
      ),
    })
    expect(markdown).toBe(
      "# T\n\nnetwork\n\n| name                         |\n| ---------------------------- |\n| [AdGuard](/acme/network/dns) |\n"
    )
  })

  test("drops the notices of components the platform doesn't provide", () => {
    const markdown = pageMarkdown({
      title: "T",
      description: "",
      tree: root(
        el("div", { className: ["doc-component-notice"] }, [
          text("El componente <Callout> no existe en la plataforma"),
        ]),
        el("p", {}, [text("Texto")])
      ),
    })
    expect(markdown).toBe("# T\n\nTexto\n")
  })

  test("an alert becomes a quote with its title in bold", () => {
    const markdown = pageMarkdown({
      title: "T",
      description: "",
      tree: root(
        el("div", { className: ["doc-alert", "doc-alert-warning"] }, [
          el("p", { className: ["doc-alert-title"] }, [text("Aviso")]),
          el("p", {}, [text("Cuidado")]),
        ])
      ),
    })
    expect(markdown).toBe("# T\n\n> **Aviso**\n>\n> Cuidado\n")
  })

  test("a diagram becomes its caption as a paragraph, then its lists", () => {
    const markdown = pageMarkdown({
      title: "Vortex",
      description: "",
      tree: root(
        el("figure", { className: ["doc-diagram"], dataDiagram: "vortex" }, [
          el("figcaption", {}, [
            el("strong", {}, [text("Cómo despliega")]),
            text(". Vortex manda a Periphery"),
          ]),
          el("ul", { className: ["doc-diagram-connections"] }, [
            el("li", {}, [
              el("a", { href: "/acme/vortex" }, [text("Vortex")]),
              text(" → Periphery: deploy"),
            ]),
          ]),
        ])
      ),
    })
    expect(markdown).toBe(
      "# Vortex\n\n**Cómo despliega**. Vortex manda a Periphery\n\n- [Vortex](/acme/vortex) → Periphery: deploy\n"
    )
  })

  test("a drawn diagram leaves its drawing out and keeps its hidden text version", () => {
    const markdown = pageMarkdown({
      title: "Vortex",
      description: "",
      tree: root(
        el("figure", { className: ["doc-diagram"], dataDiagram: "vortex" }, [
          el("figcaption", {}, [el("strong", {}, [text("Cómo despliega")])]),
          el("div", { className: ["doc-diagram-canvas"] }, [
            el("svg", { className: ["doc-diagram-svg"] }, [
              el("title", {}, [text("Cómo despliega")]),
              el("text", {}, [text("Vortex")]),
            ]),
          ]),
          el("div", { className: ["doc-diagram-text"] }, [
            el("ul", { className: ["doc-diagram-connections"] }, [
              el("li", {}, [text("Vortex → Periphery: deploy")]),
            ]),
          ]),
        ])
      ),
    })
    expect(markdown).toBe(
      "# Vortex\n\n**Cómo despliega**\n\n- Vortex → Periphery: deploy\n"
    )
  })
})

describe("bodyMarkdown", () => {
  test("writes only the body, without a title line", () => {
    expect(
      bodyMarkdown(
        root(
          el("h2", { id: "ptr" }, [text("PTR")]),
          el("p", {}, [text("Registros inversos.")])
        )
      )
    ).toBe("## PTR\n\nRegistros inversos.")
  })

  test("an absent body is empty", () => {
    expect(bodyMarkdown(null)).toBe("")
  })
})
