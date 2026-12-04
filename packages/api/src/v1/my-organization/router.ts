import { openapi } from "@orpc/openapi"
import { sessionProcedure } from "#index"
import { myOrganizationHandler } from "#v1/my-organization/handler"
import { myOrganizationInput } from "#v1/my-organization/input"
import { myOrganizationOutput } from "#v1/my-organization/output"

const tags = ["Organizations"]

// Only from a browser session: adding members and sharing widen who reads
// a user's documentation, which an agent holding an API key must not do.
export const myOrganizationRouter = {
  list: sessionProcedure
    .meta(
      openapi({
        summary: "List the caller's organizations",
        description:
          "Lists the organizations the caller belongs to, ordered by name, each with the caller's role and its member count. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .output(myOrganizationOutput.list)
    .handler(({ context }) => myOrganizationHandler.list({ context })),

  get: sessionProcedure
    .meta(
      openapi({
        summary: "Get one of the caller's organizations",
        description:
          "Gets an organization the caller belongs to, with its members and the roles the caller may add someone with. NOT_FOUND when the caller is not a member. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(myOrganizationInput.get)
    .output(myOrganizationOutput.get)
    .handler(({ context, input }) =>
      myOrganizationHandler.get({ context, input })
    ),

  create: sessionProcedure
    .meta(
      openapi({
        summary: "Create an organization",
        description:
          "Creates an organization with the caller as its only owner. CONFLICT when the slug is taken. Only from a browser session.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(myOrganizationInput.create)
    .output(myOrganizationOutput.create)
    .handler(({ context, input }) =>
      myOrganizationHandler.create({ context, input })
    ),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Rename an organization",
        description:
          "Changes the name or slug of an organization, keeping omitted fields. Owners only. Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(myOrganizationInput.update)
    .output(myOrganizationOutput.update)
    .handler(({ context, input }) =>
      myOrganizationHandler.update({ context, input })
    ),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an organization",
        description:
          "Deletes an organization with its members and repository shares. Owners only. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(myOrganizationInput.delete)
    .output(myOrganizationOutput.delete)
    .handler(({ context, input }) =>
      myOrganizationHandler.delete({ context, input })
    ),

  leave: sessionProcedure
    .meta(
      openapi({
        summary: "Leave an organization",
        description:
          "Removes the caller from an organization and ends the shares of the caller's repositories with it. CONFLICT for its last owner. Only from a browser session.",
        tags,
        method: "POST",
      })
    )
    .input(myOrganizationInput.leave)
    .output(myOrganizationOutput.leave)
    .handler(({ context, input }) =>
      myOrganizationHandler.leave({ context, input })
    ),

  listCandidates: sessionProcedure
    .meta(
      openapi({
        summary: "List who can be added to an organization",
        description:
          "Cursor-paginated list, by name, of the users who aren't members of the organization, optionally filtered by a name-or-email search. Owners, admins and global admins. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(myOrganizationInput.listCandidates)
    .output(myOrganizationOutput.listCandidates)
    .handler(({ context, input }) =>
      myOrganizationHandler.listCandidates({ context, input })
    ),

  addMember: sessionProcedure
    .meta(
      openapi({
        summary: "Add a member",
        description:
          "Adds an existing user to an organization at once, with a role. Owners and admins; only owners and global admins add an owner. CONFLICT when they are already a member. Only from a browser session.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(myOrganizationInput.addMember)
    .output(myOrganizationOutput.addMember)
    .handler(({ context, input }) =>
      myOrganizationHandler.addMember({ context, input })
    ),

  updateMemberRole: sessionProcedure
    .meta(
      openapi({
        summary: "Change a member's role",
        description:
          "Changes a member's role. Owners and admins; only owners grant or revoke owner. CONFLICT when it would leave no owner. Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(myOrganizationInput.updateMemberRole)
    .output(myOrganizationOutput.updateMemberRole)
    .handler(({ context, input }) =>
      myOrganizationHandler.updateMemberRole({ context, input })
    ),

  removeMember: sessionProcedure
    .meta(
      openapi({
        summary: "Remove a member",
        description:
          "Removes a member and ends the shares of their repositories with the organization. Owners and admins; only owners remove an owner. CONFLICT for the last owner. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(myOrganizationInput.removeMember)
    .output(myOrganizationOutput.removeMember)
    .handler(({ context, input }) =>
      myOrganizationHandler.removeMember({ context, input })
    ),
}
