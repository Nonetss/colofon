import { describe, expect, test } from "bun:test"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { ORPCError } from "@orpc/server"
import type {
  ContentRepositoryOutput,
  OwnRepositoryOutput,
} from "#v1/content/output"
import {
  addRepositoryTool,
  type ContentClient,
  type CredentialClient,
  myRepositoriesTool,
  syncTool,
  updateRepositoryTool,
} from "#v1/mcp/tools/content"

const origin = "https://docs.example.org"

const acme: ContentRepositoryOutput = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "acme",
  name: "Acme",
  url: "https://***@github.com/nonete/acme.git",
  credentialId: null,
  hosted: false,
  pushUrl: null,
  ref: "main",
  path: "",
  mcpEditing: true,
  catalogUrl: "https://docs.example.org/api/v1/content/acme/catalog.json",
  lastSyncedAt: "2026-10-16T10:00:00.000Z",
  lastCommit: "4f1c2a9",
  lastSyncError: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-10-16T10:00:00.000Z",
}

const CREDENTIAL_ID = "00000000-0000-4000-8000-0000000000c1"

const apuntes: OwnRepositoryOutput = {
  id: "00000000-0000-4000-8000-000000000002",
  slug: "apuntes",
  name: "Apuntes",
  url: "https://git.example.com/org/docs",
  credentialId: CREDENTIAL_ID,
  hosted: false,
  pushUrl: null,
  ref: "main",
  path: "docs",
  lastSyncedAt: null,
  lastCommit: null,
  lastSyncError: null,
  createdAt: "2026-10-17T10:00:00.000Z",
  updatedAt: "2026-10-17T10:00:00.000Z",
  organizations: [],
  mcpEditing: true,
}

type SavedCredentials = Awaited<ReturnType<CredentialClient["list"]>>

const anaCredential: SavedCredentials["credentials"][number] = {
  id: CREDENTIAL_ID,
  host: "git.example.com",
  username: "ana",
  inUse: true,
  unreadable: false,
  createdAt: "2026-10-17T09:00:00.000Z",
  updatedAt: "2026-10-17T09:00:00.000Z",
}

function notUsed(): never {
  throw new Error("not used")
}

type Fakes = {
  sync?: () => ContentRepositoryOutput
  listMine?: () => OwnRepositoryOutput[]
  create?: () => OwnRepositoryOutput
  update?: () => OwnRepositoryOutput
  saved?: SavedCredentials
}

/** Fake content and credential clients answering `fakes`, recording inputs. */
function clients(fakes: Fakes = {}) {
  const calls: unknown[] = []
  const created: unknown[] = []
  const updated: unknown[] = []
  const content: ContentClient = {
    syncRepository: async (input) => {
      calls.push(input)
      if (fakes.sync === undefined) return notUsed()
      return fakes.sync()
    },
    listMyRepositories: async () => {
      if (fakes.listMine === undefined) return notUsed()
      return fakes.listMine()
    },
    createMyRepository: async (input) => {
      created.push(input)
      if (fakes.create === undefined) return notUsed()
      return fakes.create()
    },
    updateMyRepository: async (input) => {
      updated.push(input)
      if (fakes.update === undefined) return notUsed()
      return fakes.update()
    },
  }
  const credentials: CredentialClient = {
    list: async () => {
      if (fakes.saved === undefined) return notUsed()
      return fakes.saved
    },
  }
  return { content, credentials, calls, created, updated }
}

function client(outcome: () => ContentRepositoryOutput) {
  return clients({ sync: outcome })
}

function text(result: CallToolResult): string {
  const [first] = result.content
  if (first?.type !== "text") throw new Error("No text content")
  return first.text
}

describe("syncTool", () => {
  test("syncs the repository by slug and says what was checked out", async () => {
    const { content, calls } = client(() => acme)

    const result = await syncTool({
      content,
      origin,
      input: { repository: "acme" },
    })

    expect(calls).toEqual([{ slug: "acme" }])
    expect(result.isError).toBeUndefined()
    expect(text(result)).toBe(
      [
        "Synced Acme (acme) at main.",
        "- Commit: 4f1c2a9",
        "- Synced at: 2026-10-16T10:00:00.000Z",
        "- Read it at https://docs.example.org/acme",
      ].join("\n")
    )
  })

  test("an unknown repository is a tool error pointing to repositories", async () => {
    const { content } = client(() => {
      throw new ORPCError("NOT_FOUND", { message: "Repositorio no encontrado" })
    })

    const result = await syncTool({
      content,
      origin,
      input: { repository: "nada" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe(
      'No repository "nada". Call repositories to list the valid slugs.'
    )
  })

  test("a git failure is a tool error with git's message", async () => {
    const { content } = client(() => {
      throw new ORPCError("BAD_GATEWAY", {
        message: "fatal: couldn't find remote ref main",
      })
    })

    const result = await syncTool({
      content,
      origin,
      input: { repository: "acme" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe(
      `Syncing "acme" failed: fatal: couldn't find remote ref main`
    )
  })

  test("any other error is rethrown", async () => {
    const { content } = client(() => {
      throw new ORPCError("FORBIDDEN")
    })

    await expect(
      syncTool({ content, origin, input: { repository: "acme" } })
    ).rejects.toThrow()
  })
})

describe("myRepositoriesTool", () => {
  test("lists the repositories with their credential and the saved credentials, never a token", async () => {
    const { content, credentials } = clients({
      listMine: () => [apuntes],
      saved: { enabled: true, credentials: [anaCredential] },
    })

    const result = await myRepositoriesTool({ content, credentials, origin })

    expect(result.isError).toBeUndefined()
    expect(text(result)).toBe(
      [
        "## Apuntes (apuntes)",
        "",
        "- URL: https://git.example.com/org/docs",
        "- Ref: main",
        "- Folder: docs",
        "- Credential: git.example.com / ana",
        "- Last sync: not synced yet",
        "- Read it at https://docs.example.org/apuntes",
        "",
        "## Saved git credentials",
        "",
        "Pass the username as credential to add_repository for a URL on that host.",
        "",
        "- git.example.com / ana",
        "",
        "New credentials are saved at https://docs.example.org/me/repositories.",
      ].join("\n")
    )
    expect(result.structuredContent).toEqual({
      repositories: [
        {
          slug: "apuntes",
          name: "Apuntes",
          url: "https://git.example.com/org/docs",
          ref: "main",
          path: "docs",
          credential: { host: "git.example.com", username: "ana" },
          lastSyncedAt: null,
          lastCommit: null,
          lastSyncError: null,
          address: "https://docs.example.org/apuntes",
        },
      ],
      credentialsEnabled: true,
      credentials: [
        { host: "git.example.com", username: "ana", unreadable: false },
      ],
    })
  })

  test("shows a failed sync with git's error and a synced one with its commit", async () => {
    const { content, credentials } = clients({
      listMine: () => [
        { ...apuntes, credentialId: null, lastSyncError: "fatal: no ref" },
        {
          ...apuntes,
          slug: "notas",
          name: "Notas",
          credentialId: null,
          lastSyncedAt: "2026-10-17T11:00:00.000Z",
          lastCommit: "abc1234",
        },
      ],
      saved: { enabled: true, credentials: [] },
    })

    const result = text(
      await myRepositoriesTool({ content, credentials, origin })
    )

    expect(result).toContain("- Credential: none")
    expect(result).toContain("- Last sync: failed: fatal: no ref")
    expect(result).toContain(
      "- Last sync: 2026-10-17T11:00:00.000Z, commit abc1234"
    )
    expect(result).toContain("You have no saved git credentials.")
  })

  test("without repositories, points to add_repository", async () => {
    const { content, credentials } = clients({
      listMine: () => [],
      saved: { enabled: true, credentials: [] },
    })

    const result = text(
      await myRepositoriesTool({ content, credentials, origin })
    )

    expect(result).toContain(
      "You have no repositories of your own. add_repository adds one."
    )
  })

  test("says so when the server can't store credentials", async () => {
    const { content, credentials } = clients({
      listMine: () => [],
      saved: { enabled: false, credentials: [] },
    })

    const result = await myRepositoriesTool({ content, credentials, origin })

    expect(text(result)).toContain("can't store git credentials")
    expect(result.structuredContent).toMatchObject({
      credentialsEnabled: false,
      credentials: [],
    })
  })

  test("marks an unreadable credential", async () => {
    const { content, credentials } = clients({
      listMine: () => [],
      saved: {
        enabled: true,
        credentials: [{ ...anaCredential, unreadable: true }],
      },
    })

    const result = text(
      await myRepositoriesTool({ content, credentials, origin })
    )

    expect(result).toContain("- git.example.com / ana (unusable:")
  })
})

describe("addRepositoryTool", () => {
  const publicInput = {
    slug: "apuntes",
    name: "Apuntes",
    url: "https://github.com/ana/apuntes.git",
    ref: "main",
    path: "",
  }

  test("adds a public repository and says its sync started", async () => {
    const { content, credentials, created } = clients({
      create: () => ({ ...apuntes, credentialId: null, path: "" }),
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: publicInput,
    })

    expect(created).toEqual([{ ...publicInput, credentialId: undefined }])
    expect(result.isError).toBeUndefined()
    expect(text(result)).toBe(
      [
        "Added Apuntes (apuntes) at main.",
        "- Folder: the root",
        "- Credential: none",
        "- Read it at https://docs.example.org/apuntes",
        "",
        'Its first sync has started. Call sync with repository "apuntes" to wait for it, or my_repositories to see how it went.',
      ].join("\n")
    )
  })

  test("resolves the credential by the URL's host and its username", async () => {
    const { content, credentials, created } = clients({
      create: () => apuntes,
      saved: {
        enabled: true,
        credentials: [
          { ...anaCredential, id: "other", host: "other.example.com" },
          anaCredential,
        ],
      },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: {
        ...publicInput,
        url: "https://git.example.com/org/docs",
        path: "docs",
        credential: "ana",
      },
    })

    expect(created).toEqual([
      {
        slug: "apuntes",
        name: "Apuntes",
        url: "https://git.example.com/org/docs",
        ref: "main",
        path: "docs",
        credentialId: CREDENTIAL_ID,
      },
    ])
    expect(text(result)).toContain("- Credential: git.example.com / ana")
  })

  test("no credential for the URL's host is an error pointing to my_repositories", async () => {
    const { content, credentials, created } = clients({
      saved: { enabled: true, credentials: [anaCredential] },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: {
        ...publicInput,
        url: "https://other.example.com/org/docs",
        credential: "ana",
      },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("Call my_repositories")
    expect(created).toEqual([])
  })

  test("a credential while the server can't store them is an error", async () => {
    const { content, credentials, created } = clients({
      saved: { enabled: false, credentials: [] },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: { ...publicInput, credential: "ana" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain("can't store git credentials")
    expect(created).toEqual([])
  })

  test("a URL with a token is refused without storing or echoing it", async () => {
    const { content, credentials, created } = clients()

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: {
        ...publicInput,
        url: "https://ana:secreto@git.example.com/org/docs",
      },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain(
      "Save the token as a git credential at https://docs.example.org/me/repositories"
    )
    expect(text(result)).not.toContain("secreto")
    expect(created).toEqual([])
  })

  test("a slug in use is an error saying to choose another", async () => {
    const { content, credentials } = clients({
      create: () => {
        throw new ORPCError("CONFLICT", { message: "Ese slug ya existe" })
      },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: { ...publicInput, slug: "acme" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe('The slug "acme" is in use. Choose another.')
  })

  test("a validation failure lists the procedure's messages with their fields", async () => {
    const { content, credentials } = clients({
      create: () => {
        throw new ORPCError("BAD_REQUEST", {
          message: "Input validation failed",
          data: {
            issues: [
              {
                path: ["url"],
                message:
                  "Esa dirección no está permitida: usa una URL https pública",
              },
            ],
          },
        })
      },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: { ...publicInput, url: "https://10.0.0.5/org/docs" },
    })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe(
      "The repository was not added: url: Esa dirección no está permitida: usa una URL https pública"
    )
  })

  test("a bad request without issues gives its message", async () => {
    const { content, credentials } = clients({
      create: () => {
        throw new ORPCError("BAD_REQUEST", {
          message: "La credencial es de otro servidor",
        })
      },
    })

    const result = await addRepositoryTool({
      content,
      credentials,
      origin,
      input: publicInput,
    })

    expect(text(result)).toBe(
      "The repository was not added: La credencial es de otro servidor"
    )
  })

  test("any other error is rethrown", async () => {
    const { content, credentials } = clients({
      create: () => {
        throw new ORPCError("INTERNAL_SERVER_ERROR")
      },
    })

    await expect(
      addRepositoryTool({ content, credentials, origin, input: publicInput })
    ).rejects.toThrow()
  })
})

describe("updateRepositoryTool", () => {
  const saved = { enabled: true, credentials: [anaCredential] }

  function update(
    input: Omit<
      Parameters<typeof updateRepositoryTool>[0]["input"],
      "repository"
    > & { repository?: string },
    fakes: Fakes = {}
  ) {
    const fake = clients({ listMine: () => [apuntes], saved, ...fakes })
    const result = updateRepositoryTool({
      content: fake.content,
      credentials: fake.credentials,
      origin,
      input: { repository: "apuntes", ...input },
    })
    return { result, updated: fake.updated }
  }

  function refused(code: string, message: string) {
    return () => {
      throw new ORPCError(code, { message })
    }
  }

  test("renames without touching the source", async () => {
    const { result, updated } = update(
      { name: "Notas" },
      { update: () => ({ ...apuntes, name: "Notas" }) }
    )
    const answered = await result

    expect(updated).toEqual([
      {
        slug: "apuntes",
        name: "Notas",
        url: undefined,
        credentialId: undefined,
        ref: undefined,
        path: undefined,
      },
    ])
    expect(text(answered)).toContain("Updated Notas (apuntes).")
    expect(text(answered)).toContain("- Credential: git.example.com / ana")
    expect(text(answered)).not.toContain("sync")
  })

  test("changes the URL and says a sync started", async () => {
    const url = "https://git.example.com/org/new"
    const { result, updated } = update(
      { url },
      { update: () => ({ ...apuntes, url }) }
    )
    const answered = await result

    expect(updated).toMatchObject([{ url, credentialId: undefined }])
    expect(text(answered)).toContain(`- URL: ${url}`)
    expect(text(answered)).toContain('Call sync with repository "apuntes"')
  })

  test("chooses the credential by username on the stored URL's host", async () => {
    const { result, updated } = update(
      { credential: "ana" },
      { update: () => apuntes }
    )
    await result

    expect(updated).toMatchObject([{ credentialId: CREDENTIAL_ID }])
  })

  test("removes the credential with null", async () => {
    const { result, updated } = update(
      { credential: null },
      { update: () => ({ ...apuntes, credentialId: null }) }
    )
    const answered = await result

    expect(updated).toMatchObject([{ credentialId: null }])
    expect(text(answered)).toContain("- Credential: none")
  })

  test("refuses a credential for another host than the new URL", async () => {
    const { result, updated } = update({
      url: "https://github.com/ana/apuntes.git",
      credential: "ana",
    })
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).toContain("github.com")
    expect(updated).toEqual([])
  })

  test("refuses a credential on a hosted repository", async () => {
    const { result, updated } = update(
      { credential: "ana" },
      { listMine: () => [{ ...apuntes, hosted: true }] }
    )
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).toContain("hosted")
    expect(updated).toEqual([])
  })

  test("refuses a URL carrying a token without quoting it", async () => {
    const { result, updated } = update({
      url: "https://ana:secreto@git.example.com/org/docs",
    })
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).not.toContain("secreto")
    expect(updated).toEqual([])
  })

  test("refuses a call that changes nothing", async () => {
    const { result, updated } = update({})
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).toContain("Nothing to change")
    expect(updated).toEqual([])
  })

  test("refuses a repository that is not among the caller's", async () => {
    const { result, updated } = update({ repository: "acme", name: "Otro" })
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).toContain('"acme"')
    expect(updated).toEqual([])
  })

  test.each([
    ["BAD_REQUEST", "Esa carpeta no vale"],
    ["FORBIDDEN", "El repositorio tiene la edición por MCP desactivada"],
  ])("answers a %s with the procedure's reason", async (code, message) => {
    const { result } = update(
      { url: "https://git.example.com/org/new" },
      { update: refused(code, message) }
    )
    const answered = await result

    expect(answered.isError).toBe(true)
    expect(text(answered)).toContain(message)
  })

  test("rethrows an unexpected error", async () => {
    const { result } = update(
      { name: "Notas" },
      { update: refused("INTERNAL_SERVER_ERROR", "boom") }
    )

    await expect(result).rejects.toThrow("boom")
  })
})
