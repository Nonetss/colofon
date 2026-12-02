import { describe, expect, test } from "bun:test"
import {
  apiCreateInput,
  apiFormFrom,
  apiFormProblems,
  apiUpdateInput,
  documentServerOf,
  emptyApiForm,
} from "@/features/openapi/manage/model/openapi-forms"
import {
  filterOperations,
  groupOperationsByTag,
} from "@/features/openapi/manage/model/operations-filter"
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
  allowSelfSigned: false,
  readTags: [],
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
    parts: null,
    clientId: null,
    tokenUrl: null,
    scope: null,
    clientAuth: null,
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
      allowSelfSigned: false,
      readTags: [],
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

const komodo: OpenApiItem = {
  ...grafana,
  id: "00000000-0000-4000-8000-0000000000b2",
  name: "komodo",
  description: null,
  readTags: ["read"],
  credential: {
    kind: "custom",
    headerName: null,
    paramName: null,
    username: null,
    parts: [
      { location: "header", name: "X-Api-Key" },
      { location: "header", name: "X-Api-Secret" },
    ],
    clientId: null,
    tokenUrl: null,
    scope: null,
    clientAuth: null,
  },
}

/** A row of a "custom" key. */
function row(location: "header" | "query", name: string, value: string) {
  return { key: `${location}-${name}`, location, name, value }
}

/** The rows without their keys, as the API sees them. */
function places(rows: { location: string; name: string; value: string }[]) {
  return rows.map(({ location, name, value }) => ({ location, name, value }))
}

describe("a key in several headers and parameters", () => {
  const custom = {
    ...tiempo,
    credentialKind: "custom" as const,
    parts: [row("header", " X-Api-Key ", "clave"), row("query", "org", "acme")],
  }

  test("creates with every row, names trimmed", () => {
    expect(apiCreateInput(custom).credential).toEqual({
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: "clave" },
        { location: "query", name: "org", value: "acme" },
      ],
    })
  })

  test("a new key needs every value, valid names and no repeated place", () => {
    expect(
      apiFormProblems(null, {
        ...custom,
        parts: [row("header", "X-Api-Key", "")],
      }).parts
    ).toBe("Fila 1: escribe su valor")
    expect(
      apiFormProblems(null, {
        ...custom,
        parts: [row("header", "X Api", "v")],
      }).parts
    ).toContain("Fila 1")
    expect(
      apiFormProblems(null, {
        ...custom,
        parts: [
          row("header", "X-Api-Key", "a"),
          row("header", "x-api-key", "b"),
        ],
      }).parts
    ).toBe("Fila 2: ya hay otra con ese nombre")
    expect(apiFormProblems(null, { ...custom, parts: [] }).parts).toBe(
      "Añade al menos una cabecera o parámetro"
    )
  })

  test("an edit starts with the stored places and empty values, and left alone changes nothing", () => {
    const values = apiFormFrom(komodo)

    expect(places(values.parts)).toEqual([
      { location: "header", name: "X-Api-Key", value: "" },
      { location: "header", name: "X-Api-Secret", value: "" },
    ])
    expect(values.readTags).toBe("read")
    expect(apiFormProblems(komodo, values)).toEqual({})
    expect(apiUpdateInput(komodo, values).credential).toBeUndefined()
  })

  test("an added row needs its value, and the edit sends every row with values only where typed", () => {
    const values = {
      ...apiFormFrom(komodo),
      parts: [...apiFormFrom(komodo).parts, row("query", "org", "")],
    }

    expect(apiFormProblems(komodo, values).parts).toBe(
      "Fila 3: escribe su valor"
    )
    const withValue = {
      ...values,
      parts: values.parts.map((part, index) =>
        index === 2 ? { ...part, value: "acme" } : part
      ),
    }
    expect(apiUpdateInput(komodo, withValue).credential).toEqual({
      kind: "custom",
      parts: [
        { location: "header", name: "X-Api-Key", value: undefined },
        { location: "header", name: "X-Api-Secret", value: undefined },
        { location: "query", name: "org", value: "acme" },
      ],
    })
  })
})

const TOKEN_URL =
  "https://sso.acme.lan/realms/master/protocol/openid-connect/token"

const keycloak: OpenApiItem = {
  ...grafana,
  id: "00000000-0000-4000-8000-0000000000b3",
  name: "keycloak",
  credential: {
    kind: "oauth2",
    headerName: null,
    paramName: null,
    username: null,
    parts: null,
    clientId: "colofon",
    tokenUrl: TOKEN_URL,
    scope: null,
    clientAuth: "body",
  },
}

describe("an OAuth2 client", () => {
  const client = {
    ...tiempo,
    credentialKind: "oauth2" as const,
    tokenUrl: ` ${TOKEN_URL} `,
    clientId: " colofon ",
    clientSecret: "secreto-largo",
  }

  test("creates with the client, its secret, no scope and the body by default", () => {
    expect(apiCreateInput(client).credential).toEqual({
      kind: "oauth2",
      tokenUrl: TOKEN_URL,
      clientId: "colofon",
      clientSecret: "secreto-largo",
      scope: null,
      clientAuth: "body",
    })
  })

  test("a new client needs a token URL, a client id, its secret and a valid scope", () => {
    expect(
      apiFormProblems(null, {
        ...client,
        tokenUrl: "sso.acme.lan",
        clientId: " ",
        clientSecret: "",
        scope: 'openid "roles"',
      })
    ).toEqual({
      tokenUrl: "Escribe la dirección http:// o https:// del token",
      clientId: "Escribe el client id",
      clientSecret: "Escribe el client secret",
      scope: "Escribe los scopes separados por un espacio, sin comillas ni \\",
    })
    expect(apiFormProblems(null, { ...client, scope: "openid roles" })).toEqual(
      {}
    )
  })

  test("an edit starts with the stored client and an empty secret, and left alone changes nothing", () => {
    const form = apiFormFrom(keycloak)

    expect(form.tokenUrl).toBe(TOKEN_URL)
    expect(form.clientId).toBe("colofon")
    expect(form.clientSecret).toBe("")
    expect(form.clientAuth).toBe("body")
    expect(apiFormProblems(keycloak, form)).toEqual({})
    expect(apiUpdateInput(keycloak, form).credential).toBeUndefined()
  })

  test("an edit sends only what changed, keeping the stored secret", () => {
    const form = {
      ...apiFormFrom(keycloak),
      scope: "openid",
      clientAuth: "basic" as const,
    }

    expect(apiUpdateInput(keycloak, form).credential).toEqual({
      kind: "oauth2",
      tokenUrl: undefined,
      clientId: undefined,
      clientSecret: undefined,
      scope: "openid",
      clientAuth: "basic",
    })
  })

  test("a new token URL needs the secret again, and then sends the whole client", () => {
    const moved = {
      ...apiFormFrom(keycloak),
      tokenUrl: "https://otro.example/token",
    }

    expect(apiFormProblems(keycloak, moved)).toEqual({
      clientSecret: "Escribe el client secret",
    })
    expect(
      apiUpdateInput(keycloak, { ...moved, clientSecret: "nuevo-secreto" })
        .credential
    ).toEqual({
      kind: "oauth2",
      tokenUrl: "https://otro.example/token",
      clientId: "colofon",
      clientSecret: "nuevo-secreto",
      scope: null,
      clientAuth: "body",
    })
  })
})

describe("read tags", () => {
  test("are sent parsed from the comma-separated text, and only when they change", () => {
    expect(
      apiCreateInput({ ...tiempo, readTags: " read, query ,, " }).readTags
    ).toEqual(["read", "query"])
    expect(apiUpdateInput(komodo, apiFormFrom(komodo)).readTags).toBeUndefined()
    expect(
      apiUpdateInput(komodo, { ...apiFormFrom(komodo), readTags: "" }).readTags
    ).toEqual([])
  })

  test("refuses repeated tags", () => {
    expect(
      apiFormProblems(null, { ...tiempo, readTags: "read, read" }).readTags
    ).toBe("Hay etiquetas repetidas")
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
      reading: true,
    },
    {
      id: "getAlert",
      method: "GET",
      path: "/alerts/{id}",
      summary: null,
      tags: ["Alertas"],
      deprecated: false,
      reading: true,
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

describe("groupOperationsByTag", () => {
  function op(id: string, tags: string[]): OpenApiOperation {
    return {
      id,
      method: "GET",
      path: `/${id}`,
      summary: null,
      tags,
      deprecated: false,
      reading: true,
    }
  }

  test("groups by tag in first-seen order, repeats a multi-tag operation and puts untagged last", () => {
    const groups = groupOperationsByTag([
      op("loose", []),
      op("list", ["read"]),
      op("deploy", ["execute", "read"]),
    ])

    expect(
      groups.map((group) => [
        group.tag,
        group.operations.map((each) => each.id),
      ])
    ).toEqual([
      ["read", ["list", "deploy"]],
      ["execute", ["deploy"]],
      [null, ["loose"]],
    ])
  })
})

describe("a written document", () => {
  const written: OpenApiItem = { ...grafana, specUrl: null }
  const draft = {
    ...emptyApiForm(),
    name: "otf",
    source: "document" as const,
    document: "openapi: 3.1.0",
  }

  test("creates with the text and no URL", () => {
    expect(apiFormProblems(null, draft)).toEqual({})
    const input = apiCreateInput(draft)
    expect(input.document).toBe("openapi: 3.1.0")
    expect(input.specUrl).toBeUndefined()
  })

  test("is needed for a new API and when leaving the URL", () => {
    const message = "Pega o carga el documento"

    expect(apiFormProblems(null, { ...draft, document: null })).toEqual({
      document: message,
    })
    expect(
      apiFormProblems(grafana, {
        ...apiFormFrom(grafana),
        source: "document",
      }).document
    ).toBe(message)
  })

  test("can't be emptied or be over 50 MB", () => {
    expect(
      apiFormProblems(written, { ...apiFormFrom(written), document: " " })
        .document
    ).toBe("Pega o carga el documento")
    expect(
      apiFormProblems(null, {
        ...draft,
        document: "é".repeat(25 * 1024 * 1024 + 1),
      }).document
    ).toBe("El documento ocupa más de 50 MB")
  })

  test("left untouched, an edit sends no document", () => {
    const values = apiFormFrom(written)

    expect(values.source).toBe("document")
    expect(apiFormProblems(written, values)).toEqual({})
    expect(apiUpdateInput(written, values)).toEqual({
      id: written.id,
      name: "grafana",
      description: "Paneles",
    })
  })

  test("changed, an edit sends the new text", () => {
    expect(
      apiUpdateInput(written, {
        ...apiFormFrom(written),
        document: "openapi: 3.1.0",
      }).document
    ).toBe("openapi: 3.1.0")
  })

  test("going back to a URL sends it", () => {
    expect(
      apiUpdateInput(written, {
        ...apiFormFrom(written),
        source: "url",
        specUrl: "https://grafana.acme.lan/v2.json",
      }).specUrl
    ).toBe("https://grafana.acme.lan/v2.json")
  })
})

describe("accepting an unverified certificate", () => {
  test("is off on a new API and sent when turned on", () => {
    expect(apiCreateInput(tiempo).allowSelfSigned).toBe(false)
    expect(
      apiCreateInput({ ...tiempo, allowSelfSigned: true }).allowSelfSigned
    ).toBe(true)
  })

  test("an edit sends it only when it changes", () => {
    const values = apiFormFrom(grafana)

    expect(apiUpdateInput(grafana, values).allowSelfSigned).toBeUndefined()
    expect(
      apiUpdateInput(grafana, { ...values, allowSelfSigned: true })
        .allowSelfSigned
    ).toBe(true)
  })
})

describe("an empty base URL field", () => {
  test("names the document's server the calls go to", () => {
    expect(documentServerOf(grafana)).toBe("https://grafana.acme.lan/api")
  })

  test("has nothing to name with its own base URL or on a new API", () => {
    expect(
      documentServerOf({ ...grafana, baseUrl: "https://otra.acme.lan" })
    ).toBeNull()
    expect(documentServerOf(null)).toBeNull()
  })
})
