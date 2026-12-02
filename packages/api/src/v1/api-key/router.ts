import { openapi } from "@orpc/openapi"
import { sessionProcedure } from "#index"
import { apiKeyHandler } from "#v1/api-key/handler"
import { apiKeyInput } from "#v1/api-key/input"
import { apiKeyOutput } from "#v1/api-key/output"

export const apiKeyRouter = {
  create: sessionProcedure
    .meta(
      openapi({
        summary: "Create an API key",
        description:
          "Browser sessions only, like every API key procedure: a key can't manage keys. Creates a new API key for the authenticated user, which acts as them (for an agent reading the documentation's llms.txt and llm.txt routes), within the scope given: some of their organizations, with or without their own resources, and some kinds of action; without a scope the key reaches everything they do. The plaintext key is returned exactly once in the response, alongside the key's metadata; store it immediately because it cannot be retrieved later.",
        tags: ["API Keys"],
        method: "POST",
        successStatus: 201,
      })
    )
    .input(apiKeyInput.create)
    .output(apiKeyOutput.create)
    .handler(({ context, input }) => {
      return apiKeyHandler.create({ context, input })
    }),

  list: sessionProcedure
    .meta(
      openapi({
        summary: "List API keys",
        description:
          "Lists the API keys owned by the authenticated user, each with its scope.",
        tags: ["API Keys"],
        method: "GET",
      })
    )
    .output(apiKeyOutput.list)
    .handler(({ context }) => {
      return apiKeyHandler.list({ context })
    }),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Change an API key",
        description:
          "Renames an API key owned by the authenticated user, changes its scope (the organizations, own resources and kinds of action it reaches), or both. The key itself and its expiry are unchanged.",
        tags: ["API Keys"],
        method: "PATCH",
      })
    )
    .input(apiKeyInput.update)
    .output(apiKeyOutput.update)
    .handler(({ context, input }) => {
      return apiKeyHandler.update({ context, input })
    }),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an API key",
        description: "Deletes an API key owned by the authenticated user.",
        tags: ["API Keys"],
        method: "DELETE",
      })
    )
    .input(apiKeyInput.delete)
    .output(apiKeyOutput.delete)
    .handler(({ context, input }) => {
      return apiKeyHandler.delete({ context, input })
    }),

  search: sessionProcedure
    .meta(
      openapi({
        summary: "Search API keys",
        description:
          "Type-ahead search over the authenticated user's own API keys by name, for suggestion-style pickers. Returns a small, unpaginated list.",
        tags: ["API Keys"],
        method: "GET",
      })
    )
    .input(apiKeyInput.search)
    .output(apiKeyOutput.search)
    .handler(({ context, input }) => {
      return apiKeyHandler.search({ context, input })
    }),
}
