import { openapi } from "@orpc/openapi"
import { keyAccess, protectedProcedure } from "#index"
import { contentEditingInput } from "#v1/content-editing/input"
import { contentEditingOutput } from "#v1/content-editing/output"
import { contentEditingHandler } from "#v1/content-editing/runtime"

// Reading a content repository's source and committing to it. Open to API
// keys on purpose: the MCP's editing tools call them. Who may edit what is
// the handler's to check.
const tags = ["Content editing"]

export const contentEditingRouter = {
  listSourceFiles: protectedProcedure
    .meta(
      keyAccess("content:edit"),
      openapi({
        summary: "List a repository's content files",
        description:
          "The content files of a repository the caller may edit, read from its branch now, with the head commit to send when committing. FORBIDDEN when the caller can't edit it; CONFLICT when its ref is not a branch.",
        tags,
        method: "GET",
      })
    )
    .input(contentEditingInput.listSourceFiles)
    .output(contentEditingOutput.listSourceFiles)
    .handler(({ context, input }) =>
      contentEditingHandler.listSourceFiles({ context, input })
    ),

  readSourceFiles: protectedProcedure
    .meta(
      keyAccess("content:edit"),
      openapi({
        summary: "Read a repository's content files",
        description:
          "The source text of up to 20 content files of a repository the caller may edit, as its branch holds them, with the head commit. BAD_REQUEST for a path that is not a content file; NOT_FOUND for a missing one.",
        tags,
        method: "GET",
      })
    )
    .input(contentEditingInput.readSourceFiles)
    .output(contentEditingOutput.readSourceFiles)
    .handler(({ context, input }) =>
      contentEditingHandler.readSourceFiles({ context, input })
    ),

  commitChanges: protectedProcedure
    .meta(
      keyAccess("content:edit"),
      openapi({
        summary: "Commit changes to a repository's content",
        description:
          "Applies the changes to the content files as one commit in the caller's name, validates the site, pushes it to the repository's branch with its saved login (never forcing) and syncs the site. All changes or none. CONFLICT when the branch moved since `base`; BAD_REQUEST for a change that can't be applied or breaks the site; BAD_GATEWAY when the push is rejected.",
        tags,
        method: "POST",
      })
    )
    .input(contentEditingInput.commitChanges)
    .output(contentEditingOutput.commitChanges)
    .handler(({ context, input }) =>
      contentEditingHandler.commitChanges({ context, input })
    ),
}
