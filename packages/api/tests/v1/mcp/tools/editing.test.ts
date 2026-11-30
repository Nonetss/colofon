import { describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { ORPCError } from "@orpc/server"
import { maintenance, noticesAbout } from "#tests/v1/mcp/tools/helpers"
import {
  commitFilesTool,
  type EditingClient,
  listFilesTool,
  readFilesTool,
} from "#v1/mcp/tools/editing"

const origin = "https://docs.example.org"

function notUsed(): never {
  throw new Error("not used")
}

/** An editing client answering only what the test gives it. */
function editingClient(fakes: Partial<EditingClient>): EditingClient {
  return {
    listSourceFiles: async () => notUsed(),
    readSourceFiles: async () => notUsed(),
    commitChanges: async () => notUsed(),
    ...fakes,
  }
}

function texts(result: CallToolResult): string[] {
  return result.content.map((block) => {
    if (block.type !== "text") throw new Error("No text content")
    return block.text
  })
}

const commitInput = {
  repository: "apuntes",
  base: "4f1c2a9",
  message: "docs: dns",
  changes: [{ action: "delete" as const, path: "docs/vieja.mdx" }],
}

const committed = {
  branch: "main",
  commit: "5e2d3b0",
  synced: true,
  syncError: null,
  problems: [],
}

describe("list_files", () => {
  test("gives the head to commit on and the files", async () => {
    const editing = editingClient({
      listSourceFiles: async () => ({
        branch: "main",
        head: "4f1c2a9",
        files: [{ path: "docs/index.mdx", size: 20 }],
        truncated: true,
      }),
    })

    const [answer] = texts(
      await listFilesTool({ editing, input: { repository: "apuntes" } })
    )

    expect(answer).toContain("branch main, head 4f1c2a9")
    expect(answer).toContain("- docs/index.mdx (20 B)")
    expect(answer).toContain("More files were left out.")
  })

  test("a branch without commits asks for no base", async () => {
    const editing = editingClient({
      listSourceFiles: async () => ({
        branch: "main",
        head: null,
        files: [],
        truncated: false,
      }),
    })

    const [answer] = texts(
      await listFilesTool({ editing, input: { repository: "apuntes" } })
    )

    expect(answer).toContain("Commit without base.")
    expect(answer).toContain("There are no content files.")
  })
})

describe("read_files", () => {
  test("one block per file, with its text untouched", async () => {
    const asked: unknown[] = []
    const editing = editingClient({
      readSourceFiles: async (input) => {
        asked.push(input)
        return {
          branch: "main",
          head: "4f1c2a9",
          files: [
            { path: "docs/a.mdx", kind: "text", content: "uno\n```\n  dos\n" },
            { path: "docs/b.png", kind: "binary", content: null },
          ],
        }
      },
    })

    const blocks = texts(
      await readFilesTool({
        editing,
        input: {
          repository: "apuntes",
          paths: ["docs/a.mdx", "docs/b.png"],
        },
      })
    )

    expect(asked).toEqual([
      { slug: "apuntes", paths: ["docs/a.mdx", "docs/b.png"] },
    ])
    expect(blocks[0]).toContain("head 4f1c2a9")
    expect(blocks[1]).toBe("File: docs/a.mdx\nuno\n```\n  dos\n")
    expect(blocks[2]).toContain("binary file")
  })
})

describe("commit_files", () => {
  test("adds the notices in force about the repository", async () => {
    const about = noticesAbout([
      { ...maintenance, resource: { kind: "repository", name: "apuntes" } },
    ])
    const editing = editingClient({ commitChanges: async () => committed })

    const [answer] = texts(
      await commitFilesTool({
        editing,
        origin,
        notice: about.notice,
        input: commitInput,
      })
    )

    expect(about.asked).toEqual([{ kind: "repository", name: "apuntes" }])
    expect(answer).toContain("Committed 5e2d3b0")
    expect(answer).toContain("about repository apuntes")
  })

  test("sends the changes and answers the commit and the address", async () => {
    const asked: unknown[] = []
    const editing = editingClient({
      commitChanges: async (input) => {
        asked.push(input)
        return committed
      },
    })

    const [answer] = texts(
      await commitFilesTool({
        editing,
        origin,
        notice: noticesAbout().notice,
        input: commitInput,
      })
    )

    expect(asked).toEqual([
      {
        slug: "apuntes",
        base: "4f1c2a9",
        message: "docs: dns",
        changes: commitInput.changes,
      },
    ])
    expect(answer).toContain("Committed 5e2d3b0 to main of apuntes.")
    expect(answer).toContain("https://docs.example.org/apuntes")
    expect(answer).not.toContain("Problems")
  })

  test("names the failed sync and the new problems", async () => {
    const editing = editingClient({
      commitChanges: async () => ({
        ...committed,
        synced: false,
        syncError: "sin red",
        problems: [
          { file: "docs/a.mdx", line: 4, message: "Enlace roto" },
          { file: "menu.yaml", line: null, message: "Sobra" },
        ],
      }),
    })

    const [answer] = texts(
      await commitFilesTool({
        editing,
        origin,
        notice: noticesAbout().notice,
        input: commitInput,
      })
    )

    expect(answer).toContain("It is pushed, but the site could not be synced")
    expect(answer).toContain("sin red")
    expect(answer).toContain("- docs/a.mdx:4: Enlace roto")
    expect(answer).toContain("- menu.yaml: Sobra")
  })

  test.each([
    ["NOT_FOUND", "Call repositories"],
    ["FORBIDDEN", "Tell the user"],
    ["CONFLICT", "call read_files again"],
    ["BAD_REQUEST", "Nothing was committed"],
    ["BAD_GATEWAY", "Nothing was committed"],
    ["PRECONDITION_FAILED", "Tell the user"],
  ])("a %s refusal says why and what to do", async (code, next) => {
    const editing = editingClient({
      commitChanges: async () => {
        throw new ORPCError(code, { message: "La razón" })
      },
    })

    const result = await commitFilesTool({
      editing,
      origin,
      notice: noticesAbout().notice,
      input: commitInput,
    })

    expect(result.isError).toBe(true)
    const [answer] = texts(result)
    expect(answer).toStartWith("La razón. ")
    expect(answer).toContain(next)
  })

  test.each([new Error("boom"), new ORPCError("INTERNAL_SERVER_ERROR")])(
    "rethrows what it doesn't expect",
    async (error) => {
      const editing = editingClient({
        commitChanges: async () => {
          throw error
        },
      })

      await expect(
        commitFilesTool({
          editing,
          origin,
          notice: noticesAbout().notice,
          input: commitInput,
        })
      ).rejects.toBe(error)
    }
  )
})

describe("a refused read", () => {
  test.each([
    ["BAD_REQUEST", "Check the paths with list_files."],
    ["CONFLICT", "Tell the user."],
    ["BAD_GATEWAY", "Tell the user."],
  ])("of %s says nothing about committing", async (code, next) => {
    const refuse = async () => {
      throw new ORPCError(code, { message: "La razón" })
    }
    const editing = editingClient({
      listSourceFiles: refuse,
      readSourceFiles: refuse,
    })

    const results = [
      await listFilesTool({ editing, input: { repository: "apuntes" } }),
      await readFilesTool({
        editing,
        input: { repository: "apuntes", paths: ["menu.yaml"] },
      }),
    ]

    for (const result of results) {
      expect(result.isError).toBe(true)
      expect(texts(result)).toEqual([`La razón. ${next}`])
    }
  })
})
