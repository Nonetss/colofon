import { openapi } from "@orpc/openapi"
import { keyAccess, protectedProcedure, sessionProcedure } from "#index"
import { sshServerHandler } from "#v1/ssh-server/handler"
import { sshServerInput } from "#v1/ssh-server/input"
import { sshServerOutput } from "#v1/ssh-server/output"

const tags = ["SSH"]

export const sshServerRouter = {
  list: protectedProcedure
    .meta(
      keyAccess("ssh:run"),
      openapi({
        summary: "List the caller's SSH servers",
        description:
          "Returns the caller's SSH servers in name order, each with its host, port, host key, credential (name and username, never a secret part), whether commands can run on it and its groups, and the servers of groups other users share with the caller, with the address an agent calls them by. Accepts an API key. Without SECRETS_ENCRYPTION_KEY it answers enabled: false; the other procedures are then SERVICE_UNAVAILABLE.",
        tags,
        method: "GET",
      })
    )
    .output(sshServerOutput.list)
    .handler(({ context }) => sshServerHandler.list({ context })),

  create: sessionProcedure
    .meta(
      openapi({
        summary: "Create an SSH server",
        description:
          "Stores a server for the caller with its host, port, the host key it must present and the credential it logs in with, one of the caller's or shared with them (NOT_FOUND otherwise). CONFLICT when the caller already has a server with that name. Only from a browser session: agents use the MCP's ssh_save_server.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(sshServerInput.create)
    .output(sshServerOutput.create)
    .handler(({ context, input }) =>
      sshServerHandler.create({ context, input })
    ),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Update an SSH server",
        description:
          "Changes an SSH server of the caller's; omitted properties keep their value. A new host or port needs the host key again (BAD_REQUEST otherwise). Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(sshServerInput.update)
    .output(sshServerOutput.update)
    .handler(({ context, input }) =>
      sshServerHandler.update({ context, input })
    ),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an SSH server",
        description:
          "Deletes an SSH server of the caller's and takes it out of their groups. Its usage log stays. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(sshServerInput.delete)
    .output(sshServerOutput.delete)
    .handler(({ context, input }) =>
      sshServerHandler.delete({ context, input })
    ),

  scanHostKey: sessionProcedure
    .meta(
      openapi({
        summary: "Read an SSH server's host key",
        description:
          "Connects to a host and port without logging in and returns the algorithm and SHA-256 fingerprint of the key it presents, to confirm before saving a server. BAD_GATEWAY when it can't be reached within 10 seconds. Writes nothing. Only from a browser session.",
        tags,
        method: "POST",
      })
    )
    .input(sshServerInput.scanHostKey)
    .output(sshServerOutput.scanHostKey)
    .handler(({ context, input }) =>
      sshServerHandler.scanHostKey({ context, input })
    ),

  usage: sessionProcedure
    .meta(
      openapi({
        summary: "List the usage of the caller's SSH servers",
        description:
          "Returns the caller's calls of the MCP ssh tool and anyone's calls on a server the caller owns, with who made each, newest first, optionally only those on one server. Holds the command (cut and masked), never its input or output. Only from a browser session.",
        tags,
        method: "GET",
      })
    )
    .input(sshServerInput.usage)
    .output(sshServerOutput.usage)
    .handler(({ context, input }) =>
      sshServerHandler.usage({ context, input })
    ),
}
