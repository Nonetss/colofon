import { z } from "zod"

import { ROLE_NAMES } from "#shared/organizations/rules"

const role = z.enum(ROLE_NAMES)

const summary = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  role: role.describe("The caller's role in the organization"),
  memberCount: z.number().int(),
  createdAt: z.string(),
})

const memberItem = z.object({
  id: z.string().describe("The member id"),
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
  role,
  isCaller: z.boolean().describe("Whether this member is the caller"),
  createdAt: z.string(),
})

const candidate = z.object({
  id: z.string().describe("The user id"),
  name: z.string(),
  email: z.string(),
  image: z.string().nullable(),
})

const done = z.object({ id: z.string(), success: z.boolean() })

export const myOrganizationOutput = {
  list: z.array(summary),
  get: summary.extend({
    members: z.array(memberItem),
    addableRoles: z
      .array(role)
      .describe(
        "The roles the caller may add someone with; empty when they can't add members"
      ),
  }),
  create: summary,
  update: summary,
  delete: done,
  leave: done,
  listCandidates: z.object({
    users: z.array(candidate),
    nextCursor: z.string().nullable(),
  }),
  addMember: memberItem,
  updateMemberRole: memberItem,
  removeMember: done,
}
