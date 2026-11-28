import { describe, expect, test } from "bun:test"
import path from "node:path"
import { readSkillsWithFiles } from "@nonete/content"

// The platform's own skills follow the same rules as a content repository's,
// so a broken one fails here instead of at startup. They all live in
// `packages/api/skills/`: `colofon` and the `colofon-*` writing skills.

const API_ROOT = path.resolve(import.meta.dir, "../../..")

async function platformSkills() {
  return await readSkillsWithFiles(API_ROOT)
}

describe("platform skills", () => {
  test("every skill is valid, colofon and the writing skills", async () => {
    const read = await platformSkills()
    expect(read.problems).toEqual([])
    expect(read.skills.map((skill) => skill.name)).toEqual([
      "colofon",
      "colofon-catalog",
      "colofon-check",
      "colofon-diagrams",
      "colofon-docs",
      "colofon-documentation",
      "colofon-new-diagram",
      "colofon-new-page",
      "colofon-pending",
      "colofon-questions",
      "colofon-review",
      "colofon-skills",
      "colofon-styles",
    ])
  })

  test("colofon is a single SKILL.md", async () => {
    const read = await platformSkills()
    const colofon = read.skills.find((skill) => skill.name === "colofon")
    expect(colofon?.files).toEqual([])
  })

  test("every reference a writing skill links to is one of its files", async () => {
    const read = await platformSkills()
    for (const skill of read.skills) {
      const files = new Set(skill.files.map((file) => file.path))
      const linked = [...skill.text.matchAll(/\]\((references\/[^)#\s]+)\)/g)]
      for (const [, target] of linked)
        expect({
          skill: skill.name,
          target,
          found: files.has(target ?? ""),
        }).toEqual({ skill: skill.name, target, found: true })
    }
  })
})
