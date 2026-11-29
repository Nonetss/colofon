// The shape every outgoing HTTP request shares, whoever plans it: the
// methods an agent may send, the headers it may never set, the JSON a body
// carries and the request ready to send.

export const REQUEST_METHODS = [
  "GET",
  "HEAD",
  "OPTIONS",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
] as const

export type RequestMethod = (typeof REQUEST_METHODS)[number]

/** Headers that would let a request reach another host than its URL's. */
export const FORBIDDEN_HEADERS = [
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "keep-alive",
  "proxy-authorization",
  "proxy-connection",
] as const

export type Json =
  | string
  | number
  | boolean
  | null
  | Json[]
  | { [key: string]: Json }

/** The request ready to send. */
export type RenderedRequest = {
  method: RequestMethod
  url: string
  headers: Headers
  body: string | undefined
}

export function isForbiddenHeader(name: string): boolean {
  const lower = name.toLowerCase()
  return FORBIDDEN_HEADERS.some((header) => header === lower)
}
