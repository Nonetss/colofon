// The operations of a stored OpenAPI 3 document: one per method under each
// path, with an id the agent calls it by, filtered by text or tag, and
// described with its schemas' references resolved, cut where they repeat or
// nest too deep. Everything here reads the document as plain JSON: it comes
// from a third party, so no shape is assumed without checking it.

export const OPERATION_METHODS = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
] as const

type LowerMethod = (typeof OPERATION_METHODS)[number]

/** The same methods as a call sends them. */
export const OPERATION_HTTP_METHODS = [
  "GET",
  "PUT",
  "POST",
  "DELETE",
  "OPTIONS",
  "HEAD",
  "PATCH",
] as const

export type OperationMethod = (typeof OPERATION_HTTP_METHODS)[number]

export type ParameterLocation = "path" | "query" | "header" | "cookie"

export type OperationParameter = {
  name: string
  in: ParameterLocation
  required: boolean
  description: string | null
  /** As the document writes it, references unresolved. */
  schema: unknown
}

export type Operation = {
  id: string
  method: OperationMethod
  path: string
  summary: string | null
  description: string | null
  tags: string[]
  deprecated: boolean
  parameters: OperationParameter[]
  /** As the document writes it, after resolving a top-level reference. */
  requestBody: Record<string, unknown> | null
  responses: Record<string, unknown>
}

/** How many references deep a described schema is expanded. */
export const SCHEMA_DEPTH = 8

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function stringOf(value: unknown): string | null {
  if (typeof value === "string" && value !== "") return value
  return null
}

function upper(method: LowerMethod): OperationMethod {
  const methods: Record<LowerMethod, OperationMethod> = {
    get: "GET",
    put: "PUT",
    post: "POST",
    delete: "DELETE",
    options: "OPTIONS",
    head: "HEAD",
    patch: "PATCH",
  }
  return methods[method]
}

function unescapePointer(segment: string): string {
  return decodeURIComponent(segment).replaceAll("~1", "/").replaceAll("~0", "~")
}

/** The value a `#/...` reference points at in `document`, or `undefined`. */
export function resolvePointer(document: Json, ref: string): unknown {
  if (!ref.startsWith("#")) return undefined
  const segments = ref
    .slice(1)
    .split("/")
    .filter((each) => each !== "")
  let current: unknown = document
  for (const segment of segments) {
    const key = unescapePointer(segment)
    if (Array.isArray(current)) {
      current = current[Number(key)]
    } else if (isRecord(current)) {
      current = current[key]
    } else {
      return undefined
    }
  }
  return current
}

/** `value` with a chain of top-level references followed, or `null`. */
function followRefs(document: Json, value: unknown): Json | null {
  const seen = new Set<string>()
  let current = value
  while (isRecord(current) && typeof current.$ref === "string") {
    if (seen.has(current.$ref)) return null
    seen.add(current.$ref)
    current = resolvePointer(document, current.$ref)
  }
  if (isRecord(current)) return current
  return null
}

function isLocation(value: unknown): value is ParameterLocation {
  return (
    value === "path" ||
    value === "query" ||
    value === "header" ||
    value === "cookie"
  )
}

function parameterOf(
  document: Json,
  value: unknown
): OperationParameter | null {
  const parameter = followRefs(document, value)
  if (parameter === null) return null
  const name = stringOf(parameter.name)
  if (name === null || !isLocation(parameter.in)) return null
  return {
    name,
    in: parameter.in,
    // A path parameter is always required, whatever the document says.
    required: parameter.in === "path" || parameter.required === true,
    description: stringOf(parameter.description),
    schema: parameter.schema,
  }
}

/** The path item's parameters overridden by the operation's own. */
function mergedParameters(
  document: Json,
  pathLevel: unknown,
  own: unknown
): OperationParameter[] {
  const merged = new Map<string, OperationParameter>()
  for (const list of [pathLevel, own]) {
    if (!Array.isArray(list)) continue
    for (const value of list) {
      const parameter = parameterOf(document, value)
      if (parameter === null) continue
      merged.set(`${parameter.in}:${parameter.name}`, parameter)
    }
  }
  return [...merged.values()]
}

function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((tag) => typeof tag === "string")
}

type Draft = Omit<Operation, "id"> & { operationId: string | null }

function draftsOf(document: Json): Draft[] {
  const paths = document.paths
  if (!isRecord(paths)) return []
  const drafts: Draft[] = []
  const ordered = Object.keys(paths).toSorted()
  for (const path of ordered) {
    const item = followRefs(document, paths[path])
    if (item === null) continue
    for (const method of OPERATION_METHODS) {
      const operation = item[method]
      if (!isRecord(operation)) continue
      const responses = followRefs(document, operation.responses)
      drafts.push({
        operationId: stringOf(operation.operationId),
        method: upper(method),
        path,
        summary: stringOf(operation.summary),
        description: stringOf(operation.description),
        tags: tagsOf(operation.tags),
        deprecated: operation.deprecated === true,
        parameters: mergedParameters(
          document,
          item.parameters,
          operation.parameters
        ),
        requestBody: followRefs(document, operation.requestBody),
        responses: responses ?? {},
      })
    }
  }
  return drafts
}

/**
 * The document's operations, by path and then method: each identified by
 * its `operationId` when no other operation shares it, else by
 * `<METHOD> <path>`.
 */
export function operationsOf(document: Json): Operation[] {
  const drafts = draftsOf(document)
  const counts = new Map<string, number>()
  for (const draft of drafts) {
    if (draft.operationId === null) continue
    counts.set(draft.operationId, (counts.get(draft.operationId) ?? 0) + 1)
  }
  return drafts.map(({ operationId, ...operation }) => {
    if (operationId !== null && counts.get(operationId) === 1) {
      return { id: operationId, ...operation }
    }
    return { id: `${operation.method} ${operation.path}`, ...operation }
  })
}

/** The methods that only read; anything else needs writing allowed. */
export const READING_METHODS: readonly OperationMethod[] = [
  "GET",
  "HEAD",
  "OPTIONS",
]

/**
 * Whether `operation` only reads: a `GET`, `HEAD` or `OPTIONS`, or an
 * operation with one of `readTags`, the API's tags that count as reading.
 */
export function countsAsReading(
  operation: Pick<Operation, "method" | "tags">,
  readTags: readonly string[]
): boolean {
  if (READING_METHODS.includes(operation.method)) return true
  return operation.tags.some((tag) => readTags.includes(tag))
}

/** Every tag the document's operations have, once, in operation order. */
export function documentTags(document: Json): string[] {
  const tags = new Set<string>()
  for (const operation of operationsOf(document)) {
    for (const tag of operation.tags) tags.add(tag)
  }
  return [...tags]
}

export function countOperations(document: Json): number {
  return draftsOf(document).length
}

export function findOperation(
  operations: Operation[],
  id: string
): Operation | undefined {
  return operations.find((operation) => operation.id === id)
}

export type OperationFilter = { query?: string; tag?: string }

function holds(text: string | null, query: string): boolean {
  if (text === null) return false
  return text.toLowerCase().includes(query)
}

/** The operations whose id, path, summary or tags hold `query`, by tag. */
export function filterOperations(
  operations: Operation[],
  filter: OperationFilter
): Operation[] {
  const query = filter.query?.trim().toLowerCase() ?? ""
  const tag = filter.tag?.trim().toLowerCase() ?? ""
  return operations.filter((operation) => {
    if (
      tag !== "" &&
      !operation.tags.some((each) => each.toLowerCase() === tag)
    ) {
      return false
    }
    if (query === "") return true
    return (
      holds(operation.id, query) ||
      holds(operation.path, query) ||
      holds(operation.summary, query) ||
      operation.tags.some((each) => holds(each, query))
    )
  })
}

/**
 * `value` with its `#/...` references expanded in place, at most `depth`
 * references deep. A reference already being expanded on the way down is
 * left as `{"$circular": ref}`, one past the depth as `{"$cut": ref}`, and
 * one to another file or URL as `{"$unresolved": ref}`.
 */
export function renderSchema(
  document: Json,
  value: unknown,
  depth: number = SCHEMA_DEPTH,
  expanding: readonly string[] = []
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => renderSchema(document, item, depth, expanding))
  }
  if (!isRecord(value)) return value
  const ref = value.$ref
  if (typeof ref === "string") {
    const { $ref: _ref, ...siblings } = value
    if (!ref.startsWith("#")) return { $unresolved: ref, ...siblings }
    if (expanding.includes(ref)) return { $circular: ref, ...siblings }
    if (expanding.length >= depth) return { $cut: ref, ...siblings }
    const target = resolvePointer(document, ref)
    if (target === undefined) return { $unresolved: ref, ...siblings }
    const rendered = renderSchema(document, target, depth, [...expanding, ref])
    if (!isRecord(rendered)) return rendered
    return {
      ...rendered,
      ...renderEntries(document, siblings, depth, expanding),
    }
  }
  return renderEntries(document, value, depth, expanding)
}

function renderEntries(
  document: Json,
  value: Json,
  depth: number,
  expanding: readonly string[]
): Json {
  const rendered: Json = {}
  for (const [key, entry] of Object.entries(value)) {
    rendered[key] = renderSchema(document, entry, depth, expanding)
  }
  return rendered
}

/** Each media type of a `content` object with its schema rendered. */
function contentOf(document: Json, content: unknown): Json {
  if (!isRecord(content)) return {}
  const rendered: Json = {}
  for (const [mediaType, entry] of Object.entries(content)) {
    if (!isRecord(entry)) continue
    rendered[mediaType] = { schema: renderSchema(document, entry.schema) }
  }
  return rendered
}

/** One operation as `api_operation` shows it, schemas rendered. */
export function describeOperation(document: Json, operation: Operation) {
  const responses: Json = {}
  for (const [status, entry] of Object.entries(operation.responses)) {
    const response = followRefs(document, entry)
    if (response === null) continue
    responses[status] = {
      description: stringOf(response.description),
      content: contentOf(document, response.content),
    }
  }
  return {
    id: operation.id,
    method: operation.method,
    path: operation.path,
    summary: operation.summary,
    description: operation.description,
    deprecated: operation.deprecated,
    tags: operation.tags,
    parameters: operation.parameters.map((parameter) => ({
      name: parameter.name,
      in: parameter.in,
      required: parameter.required,
      description: parameter.description,
      schema: renderSchema(document, parameter.schema),
    })),
    requestBody: requestBodyOf(document, operation.requestBody),
    responses,
  }
}

function requestBodyOf(document: Json, body: Json | null) {
  if (body === null) return null
  return {
    required: body.required === true,
    description: stringOf(body.description),
    content: contentOf(document, body.content),
  }
}

/** The media types an operation's request body declares. */
export function requestMediaTypes(operation: Operation): string[] {
  const content = operation.requestBody?.content
  if (!isRecord(content)) return []
  return Object.keys(content)
}

/** One field of a `multipart/form-data` body. */
export type MultipartField = { name: string; file: boolean; required: boolean }

/** Whether a rendered schema describes a file, or a list of files. */
function describesFile(schema: unknown): boolean {
  if (!isRecord(schema)) return false
  if (schema.format === "binary" || schema.format === "base64") return true
  if (typeof schema.contentMediaType === "string") return true
  return describesFile(schema.items)
}

/** A rendered schema and the members of its `allOf`. */
function schemaParts(schema: unknown): Json[] {
  if (!isRecord(schema)) return []
  if (!Array.isArray(schema.allOf)) return [schema]
  return [schema, ...schema.allOf.flatMap(schemaParts)]
}

/** The fields of an operation's multipart body, as far as it declares them. */
export function multipartFields(
  document: Json,
  operation: Operation
): MultipartField[] {
  const content = operation.requestBody?.content
  if (!isRecord(content)) return []
  const entry = content["multipart/form-data"]
  if (!isRecord(entry)) return []
  const parts = schemaParts(renderSchema(document, entry.schema))
  const required = new Set(
    parts.flatMap((part) => (Array.isArray(part.required) ? part.required : []))
  )
  return parts.flatMap((part) => {
    if (!isRecord(part.properties)) return []
    return Object.entries(part.properties).map(([name, schema]) => ({
      name,
      file: describesFile(schema),
      required: required.has(name),
    }))
  })
}
