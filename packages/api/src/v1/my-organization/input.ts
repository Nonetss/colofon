import { z } from "zod"

import {
  paginationLimit,
  sortedPaginationCursor,
} from "#shared/lists/pagination"
import { searchQuery } from "#shared/lists/search"
import { organizationSlug, ROLE_NAMES } from "#shared/organizations/rules"

const organizationId = z.string().min(1).describe("The organization id")
const role = z.enum(ROLE_NAMES).describe("A built-in organization role")

export const myOrganizationInput = {
  get: z.object({ id: organizationId }),
  create: z.object({
    name: z.string().trim().min(1).describe("The name of the organization"),
    slug: organizationSlug().describe("The slug, unique across the system"),
  }),
  update: z.object({
    id: organizationId,
    name: z.string().trim().min(1).optional().describe("The new name"),
    slug: organizationSlug().optional().describe("The new slug"),
  }),
  delete: z.object({ id: organizationId }),
  leave: z.object({ id: organizationId }),

  listCandidates: z.object({
    organizationId,
    search: searchQuery()
      .optional()
      .describe(
        "Keep only users whose name or email contains this text, ignoring case (min 2 characters)"
      ),
    limit: paginationLimit(25, 100),
    cursor: sortedPaginationCursor(),
  }),
  addMember: z.object({
    organizationId,
    userId: z.string().min(1).describe("The user to add"),
    role: role.describe("The new member's role"),
  }),
  updateMemberRole: z.object({
    memberId: z.string().min(1).describe("The member id"),
    role: role.describe("The member's new role"),
  }),
  removeMember: z.object({
    memberId: z.string().min(1).describe("The member id"),
  }),
}
