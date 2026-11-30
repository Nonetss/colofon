import type { CallToolResult } from "@modelcontextprotocol/server"
import { ORPCError } from "@orpc/server"
import { z } from "zod"
import type { AppRouterClient } from "#router"
import { contentEditingInput } from "#v1/content-editing/input"
import { errorResult, textResult } from "#v1/mcp/shared/results"
import {
  type NoticeAboutScope,
  resourceNoticesSuffix,
} from "#v1/mcp/tools/notices"

// The MCP's editing tools, served to every user. They go through the
// `v1.contentEditing` procedures as the caller, so who may edit what, the
// paths they reach and the validation are the procedures' own.

/** The `v1.contentEditing` procedures the editing tools call. */
export type EditingClient = Pick<
  AppRouterClient["v1"]["contentEditing"],
  "listSourceFiles" | "readSourceFiles" | "commitChanges"
>

export type EditingToolScope = {
  editing: EditingClient
  origin: string
}

const repository = contentEditingInput.listSourceFiles.shape.slug

export const listFilesInput = z.object({ repository })

export const readFilesInput = z.object({
  repository,
  paths: contentEditingInput.readSourceFiles.shape.paths,
})

const commitFields = contentEditingInput.commitChanges.shape

export const commitFilesInput = z.object({
  repository,
  base: commitFields.base.describe(
    "The head list_files or read_files returned; leave it out only for a branch without commits"
  ),
  message: commitFields.message,
  changes: commitFields.changes,
})

/**
 * What the agent can do about each refused commit, after the procedure's
 * reason.
 */
const COMMIT_NEXT_STEPS: Record<string, string> = {
  NOT_FOUND:
    "Call repositories to list the valid slugs and list_files for the paths.",
  FORBIDDEN:
    "Tell the user; don't try to write it another way. Only they can change who edits it, on the website.",
  CONFLICT:
    "If the branch moved, call read_files again and retry with the new head.",
  BAD_REQUEST: "Nothing was committed. Fix the changes and try again.",
  BAD_GATEWAY: "Nothing was committed. Tell the user.",
  PRECONDITION_FAILED: "Tell the user.",
}

/** The same for a refused read, which was never going to commit. */
const READ_NEXT_STEPS: Record<string, string> = {
  ...COMMIT_NEXT_STEPS,
  CONFLICT: "Tell the user.",
  BAD_REQUEST: "Check the paths with list_files.",
  BAD_GATEWAY: "Tell the user.",
}

/** The tool error for a refused call, rethrowing anything unexpected. */
function refusal(
  error: unknown,
  nextSteps: Record<string, string>
): CallToolResult {
  if (!(error instanceof ORPCError)) throw error
  const next = nextSteps[error.code]
  if (next === undefined) throw error
  return errorResult(`${error.message}. ${next}`)
}

function headLine(slug: string, branch: string, head: string | null): string {
  if (head === null) {
    return `${slug}: branch ${branch} has no commits yet. Commit without base.`
  }
  return `${slug}: branch ${branch}, head ${head}. Pass it as base to commit_files.`
}

/** `list_files`: the content files of a repository's branch. */
export async function listFilesTool({
  editing,
  input,
}: Pick<EditingToolScope, "editing"> & {
  input: z.infer<typeof listFilesInput>
}): Promise<CallToolResult> {
  try {
    const listing = await editing.listSourceFiles({ slug: input.repository })
    const lines = [
      headLine(input.repository, listing.branch, listing.head),
      "Paths are from the content folder. Read the ones you need with read_files.",
      "",
      ...listing.files.map((file) => `- ${file.path} (${file.size} B)`),
    ]
    if (listing.files.length === 0) lines.push("There are no content files.")
    if (listing.truncated) lines.push("", "More files were left out.")
    return textResult(lines.join("\n"))
  } catch (error) {
    return refusal(error, READ_NEXT_STEPS)
  }
}

const NOT_SHOWN = {
  binary: "(binary file: not shown, and it can't be edited)",
  "too-large": "(too large: not shown, and it can't be edited)",
}

type ReadFile = Awaited<
  ReturnType<EditingClient["readSourceFiles"]>
>["files"][number]

// One block per file, its text untouched after the first line, so a `replace`
// can quote it exactly.
function fileBlock(file: ReadFile) {
  const header = `File: ${file.path}`
  if (file.kind !== "text") {
    return { type: "text" as const, text: `${header}\n${NOT_SHOWN[file.kind]}` }
  }
  return { type: "text" as const, text: `${header}\n${file.content}` }
}

/** `read_files`: the source text of content files. */
export async function readFilesTool({
  editing,
  input,
}: Pick<EditingToolScope, "editing"> & {
  input: z.infer<typeof readFilesInput>
}): Promise<CallToolResult> {
  try {
    const read = await editing.readSourceFiles({
      slug: input.repository,
      paths: input.paths,
    })
    const header = {
      type: "text" as const,
      text: headLine(input.repository, read.branch, read.head),
    }
    return { content: [header, ...read.files.map(fileBlock)] }
  } catch (error) {
    return refusal(error, READ_NEXT_STEPS)
  }
}

type Committed = Awaited<ReturnType<EditingClient["commitChanges"]>>

function siteLine(result: Committed, address: string): string {
  if (result.synced) return `The site now serves it: ${address}`
  return `It is pushed, but the site could not be synced: ${result.syncError}. Call sync to try again.`
}

function problemLine(problem: Committed["problems"][number]): string {
  if (problem.line === null) return `- ${problem.file}: ${problem.message}`
  return `- ${problem.file}:${problem.line}: ${problem.message}`
}

/** `commit_files`: validate, commit, push and sync a set of changes. */
export async function commitFilesTool({
  editing,
  origin,
  notice,
  input,
}: EditingToolScope &
  NoticeAboutScope & {
    input: z.infer<typeof commitFilesInput>
  }): Promise<CallToolResult> {
  try {
    const result = await editing.commitChanges({
      slug: input.repository,
      base: input.base,
      message: input.message,
      changes: input.changes,
    })
    const lines = [
      `Committed ${result.commit} to ${result.branch} of ${input.repository}.`,
      siteLine(result, `${origin}/${input.repository}`),
    ]
    if (result.problems.length > 0) {
      lines.push(
        "",
        "Problems this change introduces (fix them in another commit):",
        ...result.problems.map(problemLine)
      )
    }
    const notices = await resourceNoticesSuffix(notice, {
      kind: "repository",
      name: input.repository,
    })
    return textResult(`${lines.join("\n")}${notices}`)
  } catch (error) {
    return refusal(error, COMMIT_NEXT_STEPS)
  }
}
