import { z } from "zod"

import { storedScopeSchema } from "#shared/api-keys/scope"
import { searchLimit, searchQuery } from "#shared/lists/search"

const scope = storedScopeSchema.describe(
  "What the key reaches: organizations, the user's own resources and the kinds of action"
)

export const apiKeyInput = {
  create: z.object({
    name: z.string().describe("The name of the API key").default("API Key"),
    expiresIn: z
      .number()
      .nullable()
      .describe(
        "The number of seconds until the API key expires; null for a key that never expires"
      )
      .default(3600 * 24 * 30),
    scope: scope
      .optional()
      .describe(
        "What the key reaches; omitted for a key that reaches everything its user does"
      ),
  }),
  update: z
    .object({
      id: z.string().describe("The id of the API key to change"),
      name: z
        .string()
        .trim()
        .min(1)
        // Better Auth's default `maximumNameLength`.
        .max(32)
        .optional()
        .describe("The new name of the API key; omitted to keep it"),
      scope: scope
        .optional()
        .describe("The new scope of the API key; omitted to keep it"),
    })
    .refine((input) => input.name !== undefined || input.scope !== undefined, {
      message: "Give a name, a scope or both",
    }),
  delete: z.object({
    id: z.string().describe("The id of the API key to delete"),
  }),
  search: z.object({
    query: searchQuery().describe("Match against the API key name"),
    limit: searchLimit(),
  }),
}
