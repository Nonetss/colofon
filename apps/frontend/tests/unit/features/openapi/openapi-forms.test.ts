import { describe, expect, test } from "bun:test"
import {
  apiCreateInput,
  apiFormFrom,
  apiFormProblems,
  apiUpdateInput,
  emptyApiForm,
} from "@/features/openapi/manage/model/openapi-forms"
import { filterOperations } from "@/features/openapi/manage/model/operations-filter"
import type {
  OpenApiItem,
  OpenApiOperation,
} from "@/features/openapi/manage/model/types"

const grafana: OpenApiItem = {
  id: "00000000-0000-4000-8000-0000000000b1",
  name: "grafana",
  description: "Paneles",
  effectiveBaseUrl: "https://grafana.acme.lan/api",
  title: "Grafana",
  version: "11",
  operationCount: 2,
  fetchedAt: "2026-01-01T00:00:00.000Z",
  hasCredential: true,
  allowWrite: false,
  status: "usable",
  lastUsedAt: null,
  specUrl: "https://grafana.acme.lan/public/openapi.json",
  baseUrl: null,
  fetchError: null,
  fetchErrorAt: null,
  credential: {
    kind: "header",
    headerName: "X-Api-Key",
    paramName: null,
    username: null,
  },
  organizations: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
}

const tiempo = {
  ...emptyApiForm(),
  name: "tiempo",
  specUrl: "https://api.tiempo.example/openapi.json",
}

describe("a new API", () => {
  test("needs a name, an http(s) document URL and a base URL without query", () => {
    expect(
      apiFormProblems(null, {
        ...emptyApiForm(),
        name: "Mal Nombre",
        specUrl: "ftp://x/openapi.json",
        baseUrl: "https://x.example/api?x=1",
      })
    ).toEqual({
      name: expect.any(String),
      specUrl: expect.any(String),
      baseUrl: "La URL base no puede tener ? ni #",
    })
  })

  test("with a key, needs where it goes and the key itself", () => {
    expect(
      apiFormProblems(null, {
        ...tiempo,
        credentialKind: "header",
        headerName: "X Api",
      })
    ).toEqual({ headerName: expect.any(String), value: "Escribe la key" })
    expect(
      apiFormProblems(null, {
        ...tiempo,
        credentialKind: "basic",
        username: "ana:x",
      })
    ).toEqual({
      username: expect.any(String),
      password: "Escribe la contraseña",
    })
  })

  test("creates without a credential, or with only the chosen kind's parts", () => {
    expect(apiCreateInput(tiempo)).toEqual({
      name: "tiempo",
      description: null,
      specUrl: "https://api.tiempo.example/openapi.json",
      baseUrl: null,
      credential: null,
      allowWrite: false,
    })
    expect(
      apiCreateInput({
        ...tiempo,
        credentialKind: "query",
        paramName: " api_key ",
        value: "valor",
        token: "ignorado",
      }).credential
    ).toEqual({ kind: "query", paramName: "api_key", value: "valor" })
  })
})

describe("an edited API", () => {
  test("starts with the key empty and, left empty, sends no credential change and doesn't download again", () => {
    const values = apiFormFrom(grafana)

    expect(values.value).toBe("")
    expect(values.headerName).toBe("X-Api-Key")
    expect(apiFormProblems(grafana, values)).toEqual({})
    expect(apiUpdateInput(grafana, values)).toEqual({
      id: grafana.id,
      name: "grafana",
      description: "Paneles",
    })
  })

  test("a new header name alone keeps the stored key", () => {
    expect(
      apiUpdateInput(grafana, {
        ...apiFormFrom(grafana),
        headerName: "X-Token",
      }).credential
    ).toEqual({ kind: "header", headerName: "X-Token", value: undefined })
  })

  test("changing the kind needs the new key, and no authentication removes it", () => {
    const bearer = {
      ...apiFormFrom(grafana),
      credentialKind: "bearer" as const,
    }

    expect(apiFormProblems(grafana, bearer).token).toBe("Escribe el token")
    expect(
      apiUpdateInput(grafana, { ...bearer, token: "t" }).credential
    ).toEqual({ kind: "bearer", token: "t" })
    expect(
      apiUpdateInput(grafana, {
        ...apiFormFrom(grafana),
        credentialKind: "none",
      }).credential
    ).toBeNull()
  })

  test("an unreadable key must be written again", () => {
    const unreadable: OpenApiItem = {
      ...grafana,
      status: "credential-unreadable",
    }

    expect(apiFormProblems(unreadable, apiFormFrom(unreadable)).value).toBe(
      "Escribe la key"
    )
  })

  test("a new document URL and writing are sent when they change", () => {
    expect(
      apiUpdateInput(grafana, {
        ...apiFormFrom(grafana),
        specUrl: "https://grafana.acme.lan/v2.json",
        allowWrite: true,
      })
    ).toMatchObject({
      specUrl: "https://grafana.acme.lan/v2.json",
      allowWrite: true,
    })
  })
})

describe("filterOperations", () => {
  const operations: OpenApiOperation[] = [
    {
      id: "search",
      method: "GET",
      path: "/search",
      summary: "Buscar paneles",
      tags: ["search"],
      deprecated: false,
    },
    {
      id: "getAlert",
      method: "GET",
      path: "/alerts/{id}",
      summary: null,
      tags: ["Alertas"],
      deprecated: false,
    },
  ]

  test("keeps what holds the text in its id, path, summary or tags, ignoring case and accents", () => {
    expect(filterOperations(operations, "PANELES").map((op) => op.id)).toEqual([
      "search",
    ])
    expect(filterOperations(operations, "alertás").map((op) => op.id)).toEqual([
      "getAlert",
    ])
    expect(filterOperations(operations, "  ")).toHaveLength(2)
  })
})
