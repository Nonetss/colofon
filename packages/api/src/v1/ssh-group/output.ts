import { z } from "zod"

const group = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  servers: z
    .array(z.object({ id: z.string(), name: z.string() }))
    .describe("Its servers, by name"),
  organizations: z
    .array(z.object({ id: z.string(), name: z.string(), slug: z.string() }))
    .describe("The organizations it is shared with, by name"),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export const sshGroupOutput = {
  group,
  list: z.object({
    enabled: z
      .boolean()
      .describe(
        "Whether the server has SSH configured (SECRETS_ENCRYPTION_KEY)"
      ),
    groups: z.array(group),
  }),
  create: group,
  update: group,
  delete: z.object({ id: z.string(), success: z.boolean() }),
  share: group,
}
