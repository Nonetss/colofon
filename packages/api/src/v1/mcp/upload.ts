import { mkdtemp, open, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { child } from "@nonete/logger"
import { callResponseText } from "#v1/mcp/tools/openapi"
import {
  type PreparedCall,
  preparedCall,
  sendPreparedCall,
  uploadProblem,
} from "#v1/openapi/executor"
import { requestMediaTypes } from "#v1/openapi/operations"
import { takeTicket, type UploadTicket } from "#v1/openapi/tickets"
import { DEFAULT_SEND_OPTIONS, type SendOptions } from "#v1/secret/request/send"

// `/mcp/upload`: the second step of `api_upload`. The ticket header is the
// whole authentication; it is a header, not part of the URL, so no log holds
// it. The body is spooled to a temporary file, so the size limit applies
// before anything reaches the API, and forwarded byte for byte with its
// content type to the call the ticket was issued for, checked again.

export const UPLOAD_TICKET_HEADER = "x-upload-ticket"

export type UploadOptions = {
  send: SendOptions
  maxBytes: number
}

export const DEFAULT_UPLOAD_OPTIONS: UploadOptions = {
  // Under the 255 s the backend's route lets the connection sit idle.
  send: { ...DEFAULT_SEND_OPTIONS, timeoutMs: 4 * 60 * 1000 },
  maxBytes: 100 * 1024 * 1024,
}

const uploadLogger = child({ module: "api-upload" })

function answer(status: number, text: string): Response {
  return new Response(`${text}\n`, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
    },
  })
}

/** A media type without its parameters, lowercased. */
function essence(mediaType: string): string {
  const [type] = mediaType.split(";")
  if (type === undefined) return ""
  return type.trim().toLowerCase()
}

function matches(declared: string, given: string): boolean {
  if (declared === "*/*" || declared === given) return true
  if (!declared.endsWith("/*")) return false
  return given.startsWith(declared.slice(0, -1))
}

/** Whether an operation declaring `declared` takes a body of `contentType`. */
export function acceptsMediaType(
  declared: string[],
  contentType: string
): boolean {
  if (declared.length === 0) return true
  const given = essence(contentType)
  return declared.some((each) => matches(essence(each), given))
}

function tooLarge(maxBytes: number): Response {
  const megabytes = Math.round(maxBytes / (1024 * 1024))
  return answer(413, `The body is over ${megabytes} MB`)
}

/** The bytes written to `path`, or `null` when over `maxBytes`. */
async function spool(
  stream: ReadableStream<Uint8Array>,
  path: string,
  maxBytes: number
): Promise<number | null> {
  const file = await open(path, "w", 0o600)
  let size = 0
  try {
    for await (const chunk of stream) {
      size += chunk.length
      if (size > maxBytes) return null
      await file.writeFile(chunk)
    }
    return size
  } finally {
    await file.close()
  }
}

type Upload = {
  ticket: UploadTicket
  call: PreparedCall
  body: ReadableStream<Uint8Array>
  contentType: string
}

/** Spools the body, sends it and answers with the API's response. */
async function forward(
  upload: Upload,
  path: string,
  options: UploadOptions
): Promise<Response> {
  const size = await spool(upload.body, path, options.maxBytes)
  if (size === null) return tooLarge(options.maxBytes)
  if (size === 0) return answer(400, "The body is empty")

  const headers = new Headers(upload.ticket.input.headers)
  headers.set("content-type", upload.contentType)
  const sent = await sendPreparedCall(
    upload.call,
    headers,
    Bun.file(path),
    options.send
  )
  const { userId, input } = upload.ticket
  const fields = {
    userId,
    api: input.address,
    operation: input.operation,
    bytes: size,
  }
  if (!sent.ok) {
    uploadLogger.warn(fields, "upload failed to reach the API")
    return answer(502, sent.message)
  }
  uploadLogger.info({ ...fields, status: sent.value.status }, "upload sent")
  return answer(200, callResponseText(sent.value))
}

/** The ticket `request` carries, spent, or why it is refused. */
function ticketOf(request: Request): UploadTicket | Response {
  if (request.method !== "POST" && request.method !== "PUT") {
    return answer(405, "Upload with POST or PUT")
  }
  const value = request.headers.get(UPLOAD_TICKET_HEADER)
  const ticket = value === null ? null : takeTicket(value)
  if (ticket !== null) return ticket
  return answer(
    401,
    `No valid ticket in ${UPLOAD_TICKET_HEADER}: a ticket works once and for a few minutes. Ask api_upload for another`
  )
}

export async function serveUpload(
  request: Request,
  options: UploadOptions = DEFAULT_UPLOAD_OPTIONS
): Promise<Response> {
  const ticket = ticketOf(request)
  if (ticket instanceof Response) return ticket
  const contentType = request.headers.get("content-type")
  const { body } = request
  if (body === null || contentType === null) {
    return answer(400, "Send a body with its content-type")
  }
  if (Number(request.headers.get("content-length")) > options.maxBytes) {
    return tooLarge(options.maxBytes)
  }

  // Again: the share, writing, the read tags or the key may have changed.
  const prepared = await preparedCall(
    ticket.userId,
    ticket.input,
    uploadProblem
  )
  if (!prepared.ok) return answer(403, prepared.message)
  const call = prepared.value
  if (call.api.id !== ticket.apiId) {
    return answer(403, `${ticket.input.address} is no longer the same API`)
  }
  const declared = requestMediaTypes(call.operation)
  if (!acceptsMediaType(declared, contentType)) {
    return answer(
      415,
      `${call.operation.id} takes ${declared.join(", ")}, not ${essence(contentType)}`
    )
  }

  const directory = await mkdtemp(join(tmpdir(), "colofon-upload-"))
  try {
    return await forward(
      { ticket, call, body, contentType },
      join(directory, "body"),
      options
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
