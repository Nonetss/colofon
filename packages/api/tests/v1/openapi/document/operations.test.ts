import { describe, expect, test } from "bun:test"
import {
  countsAsReading,
  describeOperation,
  documentTags,
  filterOperations,
  findOperation,
  multipartFields,
  operationsOf,
  renderSchema,
} from "#v1/openapi/document/operations"

const document = {
  openapi: "3.1.0",
  info: { title: "Grafana", version: "1" },
  paths: {
    "/search": {
      get: {
        operationId: "search",
        summary: "Search dashboards",
        tags: ["search"],
      },
    },
    "/dashboards/uid/{uid}": {
      parameters: [
        { name: "uid", in: "path", schema: { type: "string" } },
        { name: "verbose", in: "query", description: "path level" },
      ],
      get: {
        operationId: "getDashboardByUid",
        tags: ["dashboards"],
        parameters: [
          { name: "verbose", in: "query", required: true, description: "own" },
        ],
        responses: {
          200: {
            description: "ok",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Dashboard" },
              },
            },
          },
        },
      },
      delete: { operationId: "dup", tags: ["dashboards"] },
      trace: { operationId: "traceIt" },
    },
    "/alerts": {
      post: {
        operationId: "dup",
        requestBody: { $ref: "#/components/requestBodies/Alert" },
      },
      get: { deprecated: true },
    },
  },
  components: {
    schemas: {
      Dashboard: {
        type: "object",
        properties: {
          title: { type: "string" },
          panels: {
            type: "array",
            items: { $ref: "#/components/schemas/Panel" },
          },
        },
      },
      Panel: {
        type: "object",
        properties: {
          children: {
            type: "array",
            items: { $ref: "#/components/schemas/Panel" },
          },
        },
      },
    },
    requestBodies: {
      Alert: {
        required: true,
        content: { "application/json": { schema: { type: "object" } } },
      },
    },
  },
}

describe("operationsOf", () => {
  const operations = operationsOf(document)

  test("one per method, by path then method, leaving trace out", () => {
    expect(operations.map((each) => `${each.method} ${each.path}`)).toEqual([
      "GET /alerts",
      "POST /alerts",
      "GET /dashboards/uid/{uid}",
      "DELETE /dashboards/uid/{uid}",
      "GET /search",
    ])
  })

  test("an operation without operationId, or with a repeated one, is named by method and path", () => {
    expect(operations.map((each) => each.id)).toEqual([
      "GET /alerts",
      "POST /alerts",
      "getDashboardByUid",
      "DELETE /dashboards/uid/{uid}",
      "search",
    ])
  })

  test("merges the path item's parameters, the operation's winning, and a path parameter is required", () => {
    const operation = findOperation(operations, "getDashboardByUid")

    expect(operation?.parameters).toEqual([
      {
        name: "uid",
        in: "path",
        required: true,
        description: null,
        schema: { type: "string" },
      },
      {
        name: "verbose",
        in: "query",
        required: true,
        description: "own",
        schema: undefined,
      },
    ])
  })

  test("resolves a referenced request body", () => {
    expect(
      findOperation(operations, "POST /alerts")?.requestBody
    ).toMatchObject({ required: true })
  })

  test("a document without paths has none", () => {
    expect(operationsOf({ openapi: "3.1.0" })).toEqual([])
  })
})

describe("filterOperations", () => {
  const operations = operationsOf(document)

  test("by text in the id, path, summary or tags, ignoring case", () => {
    expect(
      filterOperations(operations, { query: "DASHBOARD" }).map(
        (each) => each.id
      )
    ).toEqual(["getDashboardByUid", "DELETE /dashboards/uid/{uid}", "search"])
  })

  test("by tag", () => {
    expect(
      filterOperations(operations, { tag: "search" }).map((each) => each.id)
    ).toEqual(["search"])
  })
})

describe("renderSchema", () => {
  test("expands references and marks a circular one", () => {
    const rendered = renderSchema(document, {
      $ref: "#/components/schemas/Dashboard",
    })

    expect(rendered).toEqual({
      type: "object",
      properties: {
        title: { type: "string" },
        panels: {
          type: "array",
          items: {
            type: "object",
            properties: {
              children: {
                type: "array",
                items: { $circular: "#/components/schemas/Panel" },
              },
            },
          },
        },
      },
    })
  })

  test("cuts past the depth and leaves an external reference unresolved", () => {
    expect(
      renderSchema(document, { $ref: "#/components/schemas/Dashboard" }, 0)
    ).toEqual({ $cut: "#/components/schemas/Dashboard" })
    expect(renderSchema(document, { $ref: "other.yaml#/X" })).toEqual({
      $unresolved: "other.yaml#/X",
    })
    expect(
      renderSchema(document, { $ref: "#/components/schemas/None" })
    ).toEqual({ $unresolved: "#/components/schemas/None" })
  })
})

describe("describeOperation", () => {
  test("shows the parameters and responses with their schemas rendered", () => {
    const operation = findOperation(operationsOf(document), "getDashboardByUid")
    if (operation === undefined) throw new Error("operation missing")

    const described = describeOperation(document, operation)

    expect(described).toMatchObject({
      method: "GET",
      path: "/dashboards/uid/{uid}",
      requestBody: null,
      responses: {
        200: {
          description: "ok",
          content: {
            "application/json": { schema: { type: "object" } },
          },
        },
      },
    })
  })
})

describe("operations that count as reading", () => {
  test("GET, HEAD and OPTIONS always read", () => {
    for (const method of ["GET", "HEAD", "OPTIONS"] as const) {
      expect(countsAsReading({ method, tags: [] }, [])).toBe(true)
    }
  })

  test("a POST reads only with one of the read tags", () => {
    const read = { method: "POST" as const, tags: ["read"] }
    const execute = { method: "POST" as const, tags: ["execute"] }

    expect(countsAsReading(read, ["read"])).toBe(true)
    expect(countsAsReading(execute, ["read"])).toBe(false)
    expect(countsAsReading(read, [])).toBe(false)
  })

  test("the document's tags, once each in operation order", () => {
    expect(
      documentTags({
        openapi: "3.1.0",
        paths: {
          "/read/a": { post: { tags: ["read"] } },
          "/execute/b": { post: { tags: ["execute", "read"] } },
          "/c": { get: {} },
        },
      })
    ).toEqual(["execute", "read"])
  })
})

describe("multipartFields", () => {
  function fieldsOf(content: Record<string, unknown>) {
    const upload = {
      components: {
        schemas: {
          Meta: {
            type: "object",
            required: ["title"],
            properties: { title: { type: "string" } },
          },
        },
      },
      paths: {
        "/documents": {
          post: { operationId: "upload", requestBody: { content } },
        },
      },
    }
    const [operation] = operationsOf(upload)
    if (operation === undefined) throw new Error("no operation")
    return multipartFields(upload, operation)
  }

  test("tells files from text, through references and allOf", () => {
    const schema = {
      allOf: [{ $ref: "#/components/schemas/Meta" }],
      required: ["file"],
      properties: {
        file: { type: "string", format: "binary" },
        pages: { type: "array", items: { contentMediaType: "image/png" } },
        note: { type: "string" },
      },
    }

    expect(fieldsOf({ "multipart/form-data": { schema } })).toEqual([
      { name: "file", file: true, required: true },
      { name: "pages", file: true, required: false },
      { name: "note", file: false, required: false },
      { name: "title", file: false, required: true },
    ])
  })

  test("none for another media type", () => {
    expect(fieldsOf({ "application/pdf": {} })).toEqual([])
  })
})
