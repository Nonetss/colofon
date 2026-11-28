import { describe, expect, test } from "bun:test"
import { contentFileAccess } from "#contract/content-files"

describe("content file access", () => {
  test.each([
    "doc.config.yaml",
    "menu.yaml",
    "questions.md",
    "docs/index.mdx",
    "docs/red/img/mapa.png",
    "catalog/maquinas/_type.yaml",
    "diagrams/red.json",
    "styles/theme.css",
    "skills/deploy/SKILL.md",
  ])("%s is written", (file) => {
    expect(contentFileAccess(file)).toBe("write")
  })

  test.each(["AGENTS.md", "CLAUDE.md"])("%s is only read", (file) => {
    expect(contentFileAccess(file)).toBe("read")
  })

  test.each([
    "",
    "docs",
    "package.json",
    "src/index.ts",
    "docs.ts",
    "documentacion/docs/index.mdx",
    ".github/workflows/ci.yml",
    "docs/.env",
    ".git/config",
    "docs/../src/index.ts",
    "../doc.config.yaml",
    "/docs/index.mdx",
    "docs//index.mdx",
    "docs/./index.mdx",
    "docs\\..\\x",
    "docs/a\nb.mdx",
    "docs/a\u0000b.mdx",
    "sub/AGENTS.md",
    `docs/${"a".repeat(1100)}.mdx`,
  ])("%j is out of reach", (file) => {
    expect(contentFileAccess(file)).toBe("none")
  })
})
