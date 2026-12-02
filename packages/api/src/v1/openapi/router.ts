import { openapi } from "@orpc/openapi"
import { keyAccess, protectedProcedure, sessionProcedure } from "#index"
import { openApiHandler } from "#v1/openapi/handler"
import { openApiInput } from "#v1/openapi/input"
import { openApiOutput } from "#v1/openapi/output"

const tags = ["APIs"]

export const openApiRouter = {
  list: protectedProcedure
    .meta(
      keyAccess("apis:call"),
      openapi({
        summary: "List the caller's APIs",
        description:
          "Returns the caller's APIs in name order with their document's title, version and operation count, where calls go, where each one's credential goes (never its token, value or password), whether each is usable and the organizations each is shared with, and the APIs shared with the caller with the address their agent calls them by. Accepts an API key. Without SECRETS_ENCRYPTION_KEY it answers enabled: false; the other procedures are then SERVICE_UNAVAILABLE.",
        tags,
        method: "GET",
      })
    )
    .output(openApiOutput.list)
    .handler(({ context }) => openApiHandler.list({ context })),

  create: sessionProcedure
    .meta(
      openapi({
        summary: "Register an API from its OpenAPI document",
        description:
          "Downloads the OpenAPI document at specUrl, or reads the one given as document (JSON or YAML; OpenAPI 3.0, 3.1 or Swagger 2.0; at most 50 MB), and stores the API with it and its own credential, encrypted. The credential is sent with the download only when baseUrl is set and has the document's origin. BAD_REQUEST unless exactly one of specUrl and document is given, when the document can't be downloaded or read, or when neither baseUrl nor the document gives a base URL; CONFLICT when the caller already has an API with that name. With allowSelfSigned the certificate of its calls and its document isn't verified. Only from a browser session.",
        tags,
        method: "POST",
        successStatus: 201,
      })
    )
    .input(openApiInput.create)
    .output(openApiOutput.create)
    .handler(({ context, input }) => openApiHandler.create({ context, input })),

  update: sessionProcedure
    .meta(
      openapi({
        summary: "Update an API",
        description:
          "Changes an API of the caller's; omitted properties keep their value. An omitted credential keeps the stored one, null removes it, and an omitted token, value or password keeps the stored one. A new specUrl downloads the document again and a new document replaces the stored one or the specUrl; one that can't be downloaded or read refuses the change with BAD_REQUEST. Only from a browser session.",
        tags,
        method: "PATCH",
      })
    )
    .input(openApiInput.update)
    .output(openApiOutput.update)
    .handler(({ context, input }) => openApiHandler.update({ context, input })),

  refresh: sessionProcedure
    .meta(
      openapi({
        summary: "Download an API's document again",
        description:
          "Downloads the API's OpenAPI document again and stores it; CONFLICT for an API whose document is written on the platform. A failed download keeps the stored document and records the error and its time on the API, returned as fetchError. Only from a browser session.",
        tags,
        method: "POST",
      })
    )
    .input(openApiInput.refresh)
    .output(openApiOutput.refresh)
    .handler(({ context, input }) =>
      openApiHandler.refresh({ context, input })
    ),

  delete: sessionProcedure
    .meta(
      openapi({
        summary: "Delete an API",
        description:
          "Deletes an API of the caller's with its credential and its shares. Only from a browser session.",
        tags,
        method: "DELETE",
      })
    )
    .input(openApiInput.delete)
    .output(openApiOutput.delete)
    .handler(({ context, input }) => openApiHandler.delete({ context, input })),

  operations: protectedProcedure
    .meta(
      keyAccess("apis:call"),
      openapi({
        summary: "List an API's operations",
        description:
          "Returns the operations of an API the caller owns or that is shared with them, by path and method, with the id an agent calls each by. NOT_FOUND for any other API. Accepts an API key.",
        tags,
        method: "GET",
      })
    )
    .input(openApiInput.operations)
    .output(openApiOutput.operations)
    .handler(({ context, input }) =>
      openApiHandler.operations({ context, input })
    ),

  document: protectedProcedure
    .meta(
      keyAccess("apis:call"),
      openapi({
        summary: "Get an API's written document",
        description:
          "Returns the text of the document of an API of the caller's that is written on the platform. CONFLICT when it is downloaded from a URL; NOT_FOUND for any other API, shared ones included. Accepts an API key.",
        tags,
        method: "GET",
      })
    )
    .input(openApiInput.document)
    .output(openApiOutput.document)
    .handler(({ context, input }) =>
      openApiHandler.document({ context, input })
    ),

  share: sessionProcedure
    .meta(
      openapi({
        summary: "Share an API with organizations",
        description:
          "Replaces the organizations an API of the caller's is shared with; their members' agents can then call it with its credential, never reading it. Every organization must be one the caller belongs to (NOT_FOUND otherwise). CONFLICT when another API with that name is already shared with one of them. Only from a browser session.",
        tags,
        method: "PUT",
      })
    )
    .input(openApiInput.share)
    .output(openApiOutput.share)
    .handler(({ context, input }) => openApiHandler.share({ context, input })),
}
