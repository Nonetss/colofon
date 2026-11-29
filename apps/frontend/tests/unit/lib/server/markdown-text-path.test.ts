import { describe, expect, test } from "bun:test"
import {
  isMarkdownTextPath,
  isOptionalCredentialPath,
} from "@/lib/server/markdown-text-path"

describe("isMarkdownTextPath", () => {
  test("the global and repository indexes are text paths", () => {
    expect(isMarkdownTextPath("/llms.txt")).toBe(true)
    expect(isMarkdownTextPath("/acme/llms.txt")).toBe(true)
  })

  test("a page's or a repository home's llm.txt is a text path", () => {
    expect(isMarkdownTextPath("/acme/llm.txt")).toBe(true)
    expect(isMarkdownTextPath("/acme/red/dns/llm.txt")).toBe(true)
  })

  test("reader pages and look-alikes are not", () => {
    expect(isMarkdownTextPath("/acme/red/dns")).toBe(false)
    expect(isMarkdownTextPath("/llms.txt/x")).toBe(false)
    expect(isMarkdownTextPath("/acme/llm.txtx")).toBe(false)
    expect(isMarkdownTextPath("/llm.txt")).toBe(false)
    expect(isMarkdownTextPath("/acme/red/llms.txt")).toBe(false)
  })
})

describe("isOptionalCredentialPath", () => {
  test("the global index and the skills routes need no credential", () => {
    expect(isOptionalCredentialPath("/llms.txt")).toBe(true)
    expect(
      isOptionalCredentialPath("/.well-known/agent-skills/index.json")
    ).toBe(true)
    expect(
      isOptionalCredentialPath("/.well-known/agent-skills/acme-deploy/SKILL.md")
    ).toBe(true)
  })

  test("a skill's archive and each of its files need no credential", () => {
    for (const path of [
      "/.well-known/agent-skills/colofon-diagrams.tar.gz",
      "/.well-known/agent-skills/colofon-diagrams/references/type-bar.md",
      "/.well-known/agent-skills/colofon-docs/notas.md",
    ])
      expect(isOptionalCredentialPath(path)).toBe(true)
  })

  test("a repository's index, the pages and look-alikes still do", () => {
    for (const path of [
      "/acme/llms.txt",
      "/acme/red/dns/llm.txt",
      "/.well-known/agent-skills/",
      "/.well-known/agent-skills/../SKILL.md",
      "/.well-known/agent-skills/acme/../colofon/SKILL.md",
      "/.well-known/agent-skills/acme/./SKILL.md",
      "/.well-known/agent-skills/acme//SKILL.md",
      "/.well-known/agent-skills/acme/",
      "/.well-known/agent-skills/Acme.tar.gz",
      "/.well-known/agent-skills/acme.tar.gz/x",
      "/.well-known/other",
    ])
      expect(isOptionalCredentialPath(path)).toBe(false)
  })
})
