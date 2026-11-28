import { z } from "zod"

const name = z
  .string()
  .min(1)
  .max(40)
  .regex(/^[a-z0-9][a-z0-9-]*$/)
  .describe(
    "Name members' agents call its servers through (<organization>/<group>/<server>): lowercase letters, digits and dashes, unique among the caller's groups"
  )

const description = z
  .string()
  .max(500)
  .nullable()
  .describe("What the group holds; null for none")

const serverIds = z
  .array(z.uuid())
  .max(200)
  .transform((list) => [...new Set(list)])
  .describe(
    "Every server of the caller's in the group, replacing the current ones"
  )

const id = z.uuid().describe("Id of one of the caller's SSH server groups")

export const sshGroupInput = {
  create: z.object({
    name,
    description: description.default(null),
    serverIds: serverIds.default([]),
  }),
  update: z.object({
    id,
    name: name.optional(),
    description: description.optional(),
    serverIds: serverIds.optional(),
  }),
  delete: z.object({ id }),
  share: z.object({
    id,
    organizationIds: z
      .array(z.string().min(1))
      .max(100)
      .describe(
        "Every organization to share it with, replacing the current ones; empty makes it private"
      ),
  }),
}
