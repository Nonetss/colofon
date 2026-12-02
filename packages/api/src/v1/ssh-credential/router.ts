import { openapi } from "@orpc/openapi"
import { keyAccess, protectedProcedure, sessionProcedure } from "#index"
import { sshCredentialHandler } from "#v1/ssh-credential/handler"
import { sshCredentialInput } from "#v1/ssh-credential/input"
import { sshCredentialOutput } from "#v1/ssh-credential/output"

const tags = ["SSH"]

export const sshCredentialRouter = {
  list: protectedProcedure
    .meta(
      keyAccess("ssh:run"),
      openapi({
        summary: "List the caller's SSH credentials",
        description:
          "Returns the caller's SSH credentials in name order with their username, kind, the organizations each is shared with and the caller's servers that use it, and the credentials shared with the caller, never a password, key or passphrase. Accepts an API key. Without SECRETS_ENCRYPTION_KEY it answers enabled: false; the other procedures are then SERVICE_UNAVAILABLE.",
        tags,
        method: "GET",
      })
    )
    .output(sshCredentialOutput.list)
    .handler(({ context }) => sshCredentialHandler.list({ context })),

  create: sessionProcedure
    .meta(
      openapi({
        summary: "Create an SSH credential",
        description:
          "Stores a username with a password, or with a private key and its passphrase, encrypted. BAD_REQUEST when the key can't be parsed or its passphrase is missing or wrong; CONFLICT when the caller already has a credential with that name. Only from a browser session: a request with an API key is FORBIDDEN.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(sshCredentialInput.create)
    .output(sshCredentialOutput.create)
    .handler(({ context, input }) =>
      sshCredentialHandler.create({ context, input })
    ),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Update an SSH credential",
        description:
          "Changes an SSH credential of the caller's; omitted properties keep their value, and an omitted password, key or passphrase keeps the stored one. Changing the kind needs the new kind's password or key. Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(sshCredentialInput.update)
    .output(sshCredentialOutput.update)
    .handler(({ context, input }) =>
      sshCredentialHandler.update({ context, input })
    ),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an SSH credential",
        description:
          "Deletes an SSH credential of the caller's. CONFLICT while one of the caller's servers uses it; other users' servers that use it through a share are left without a credential. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(sshCredentialInput.delete)
    .output(sshCredentialOutput.delete)
    .handler(({ context, input }) =>
      sshCredentialHandler.delete({ context, input })
    ),

  share: sessionProcedure
    .meta(
      openapi({
        summary: "Share an SSH credential with organizations",
        description:
          "Replaces the organizations an SSH credential of the caller's is shared with; their members can then pick it for their own servers, never reading it. Every organization must be one the caller belongs to (NOT_FOUND otherwise). CONFLICT when another credential with that name is already shared with one of them. Only from a browser session.",
        tags,
        method: "PUT",
      })
    )
    .input(sshCredentialInput.share)
    .output(sshCredentialOutput.share)
    .handler(({ context, input }) =>
      sshCredentialHandler.share({ context, input })
    ),
}
