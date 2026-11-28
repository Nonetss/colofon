import { MAX_FILE_BYTES } from "@nonete/content"
import { z } from "zod"
import { contentInput } from "#v1/content/input"

/** Files read by one call. */
export const MAX_READ_PATHS = 20

/** Changes one commit takes. */
export const MAX_CHANGES = 50

const repository = contentInput.syncRepository.shape.slug

const path = z
  .string()
  .min(1)
  .max(1024)
  .describe(
    "Path from the content folder, with / separators: docs/red/dns.mdx, menu.yaml"
  )

// Checked in bytes by the commit; this only bounds the request.
const text = z.string().max(MAX_FILE_BYTES)

const change = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("write").describe("Create the file or replace it whole"),
    path,
    content: text.describe("The file's whole text"),
  }),
  z.object({
    action: z
      .literal("replace")
      .describe("Replace one exact text that occurs once in the file"),
    path,
    old: text.min(1).describe("The exact text to replace, found once"),
    new: text.describe("What goes in its place"),
  }),
  z.object({
    action: z.literal("delete").describe("Delete the file"),
    path,
  }),
])

export type ContentChangeInput = z.infer<typeof change>

export const contentEditingInput = {
  listSourceFiles: z.object({ slug: repository }),
  readSourceFiles: z.object({
    slug: repository,
    paths: z.array(path).min(1).max(MAX_READ_PATHS),
  }),
  commitChanges: z.object({
    slug: repository,
    base: z
      .string()
      .min(1)
      .max(64)
      .optional()
      .describe(
        "The head commit the files were read at; left out only for a branch without commits"
      ),
    message: z
      .string()
      .trim()
      .min(1)
      .max(5000)
      .describe("The commit message; the platform adds who made the change"),
    changes: z.array(change).min(1).max(MAX_CHANGES),
  }),
}
