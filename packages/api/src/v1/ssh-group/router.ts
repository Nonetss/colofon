import { openapi } from "@orpc/openapi"
import { keyAccess, protectedProcedure, sessionProcedure } from "#index"
import { sshGroupHandler } from "#v1/ssh-group/handler"
import { sshGroupInput } from "#v1/ssh-group/input"
import { sshGroupOutput } from "#v1/ssh-group/output"

const tags = ["SSH"]

export const sshGroupRouter = {
  list: protectedProcedure
    .meta(
      keyAccess("ssh:run"),
      openapi({
        summary: "List the caller's SSH server groups",
        description:
          "Returns the caller's SSH server groups in name order with their servers and the organizations each is shared with. Accepts an API key. Without SECRETS_ENCRYPTION_KEY it answers enabled: false; the other procedures are then SERVICE_UNAVAILABLE.",
        tags,
        method: "GET",
      })
    )
    .output(sshGroupOutput.list)
    .handler(({ context }) => sshGroupHandler.list({ context })),

  create: sessionProcedure
    .meta(
      openapi({
        summary: "Create an SSH server group",
        description:
          "Stores a group of the caller's own servers (NOT_FOUND for any other). CONFLICT when the caller already has a group with that name. Only from a browser session: agents use the MCP's ssh_save_group.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(sshGroupInput.create)
    .output(sshGroupOutput.create)
    .handler(({ context, input }) =>
      sshGroupHandler.create({ context, input })
    ),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Update an SSH server group",
        description:
          "Changes a group of the caller's; omitted properties keep their value and a server list replaces its servers. CONFLICT when a rename collides with a group shared with one of its organizations. Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(sshGroupInput.update)
    .output(sshGroupOutput.update)
    .handler(({ context, input }) =>
      sshGroupHandler.update({ context, input })
    ),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an SSH server group",
        description:
          "Deletes a group of the caller's and its shares; its servers stay. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(sshGroupInput.delete)
    .output(sshGroupOutput.delete)
    .handler(({ context, input }) =>
      sshGroupHandler.delete({ context, input })
    ),

  share: sessionProcedure
    .meta(
      openapi({
        summary: "Share an SSH server group with organizations",
        description:
          "Replaces the organizations a group of the caller's is shared with; their members' agents can then run commands on every server in it, with each server's credential, never reading it. Every organization must be one the caller belongs to (NOT_FOUND otherwise). CONFLICT when another group with that name is already shared with one of them. Only from a browser session.",
        tags,
        method: "PUT",
      })
    )
    .input(sshGroupInput.share)
    .output(sshGroupOutput.share)
    .handler(({ context, input }) => sshGroupHandler.share({ context, input })),
}
