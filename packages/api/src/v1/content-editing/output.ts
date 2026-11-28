import { z } from "zod"

const branch = z.string().describe("The branch read and committed to")

const head = z
  .string()
  .nullable()
  .describe(
    "The branch's commit, to send as base when committing; null without commits"
  )

const problem = z.object({
  file: z.string().describe("Path from the content folder"),
  line: z.number().int().nullable(),
  message: z.string(),
})

export const contentEditingOutput = {
  listSourceFiles: z.object({
    branch,
    head,
    files: z.array(
      z.object({
        path: z.string().describe("Path from the content folder"),
        size: z.number().int().describe("Bytes"),
      })
    ),
    truncated: z.boolean().describe("Whether more files were left out"),
  }),
  readSourceFiles: z.object({
    branch,
    head,
    files: z.array(
      z.object({
        path: z.string(),
        kind: z
          .enum(["text", "binary", "too-large"])
          .describe("Whether the content is included, and why not"),
        content: z.string().nullable(),
      })
    ),
  }),
  commitChanges: z.object({
    branch,
    commit: z.string().describe("The commit pushed"),
    synced: z
      .boolean()
      .describe("Whether the site already serves the new commit"),
    syncError: z
      .string()
      .nullable()
      .describe("Why the site could not be synced after the push"),
    problems: z
      .array(problem)
      .describe("The problems this change adds to the site"),
  }),
}
