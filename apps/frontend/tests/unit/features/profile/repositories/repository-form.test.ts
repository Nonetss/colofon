import { describe, expect, test } from "bun:test"
import { skipToken } from "@tanstack/react-query"
import {
  createInput,
  mcpEditingOf,
  myBranchesSource,
  myRepositorySourceOf,
  readOnlyOrganizationIds,
  sharedOrganizationIds,
  updateInput,
} from "@/features/profile/repositories/model/repository-form"
import type { MyRepository } from "@/features/profile/repositories/model/types"

const AT = "2026-02-01T10:00:00.000Z"

const stored: MyRepository = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "apuntes",
  name: "Apuntes",
  url: "https://***@github.com/ana/apuntes.git",
  credentialId: null,
  hosted: false,
  pushUrl: null,
  ref: "main",
  path: "",
  mcpEditing: true,
  lastSyncedAt: null,
  lastCommit: null,
  lastSyncError: null,
  createdAt: AT,
  updatedAt: AT,
  organizations: [],
}

describe("createInput", () => {
  test("sends the slug with the form's fields", () => {
    expect(
      createInput("apuntes", "url", {
        name: "Apuntes",
        url: "https://github.com/ana/apuntes.git",
        ref: "main",
        path: "docs",
      })
    ).toEqual({
      slug: "apuntes",
      name: "Apuntes",
      url: "https://github.com/ana/apuntes.git",
      ref: "main",
      path: "docs",
    })
  })
})

describe("updateInput", () => {
  test("sends only what changed, and an empty URL keeps the stored one", () => {
    expect(
      updateInput(stored, { name: "Notas", url: "", ref: "main", path: "" })
    ).toEqual({ slug: "apuntes", name: "Notas" })
  })

  test("a typed URL and a new ref are sent", () => {
    expect(
      updateInput(stored, {
        name: "Apuntes",
        url: "https://github.com/ana/otro.git",
        ref: "produccion",
        path: "",
      })
    ).toEqual({
      slug: "apuntes",
      url: "https://github.com/ana/otro.git",
      ref: "produccion",
    })
  })

  test("a changed content folder is sent, and emptying it goes back to the root", () => {
    expect(
      updateInput(stored, {
        name: "Apuntes",
        url: "",
        ref: "main",
        path: "docs",
      })
    ).toEqual({ slug: "apuntes", path: "docs" })
    expect(
      updateInput(
        { ...stored, path: "docs" },
        { name: "Apuntes", url: "", ref: "main", path: "" }
      )
    ).toEqual({ slug: "apuntes", path: "" })
  })
})

describe("myBranchesSource", () => {
  test("nothing is read while the dialog is closed", () => {
    expect(myBranchesSource(false, null, "https://github.com/a/b.git")).toBe(
      skipToken
    )
  })

  test("a complete https URL is read as typed", () => {
    expect(myBranchesSource(true, null, "https://github.com/a/b.git")).toEqual({
      url: "https://github.com/a/b.git",
    })
  })

  test("an incomplete or http URL is not read yet", () => {
    expect(myBranchesSource(true, null, "https://")).toBe(skipToken)
    expect(myBranchesSource(true, null, "http://github.com/a/b.git")).toBe(
      skipToken
    )
    expect(myBranchesSource(true, null, "")).toBe(skipToken)
  })

  test("editing with the URL left empty reads the stored repository", () => {
    expect(myBranchesSource(true, stored, "")).toEqual({ slug: "apuntes" })
  })
})

describe("the saved login", () => {
  const values = {
    name: "Apuntes",
    url: "",
    ref: "main",
    path: "",
  }

  test("a create sends the credential id when one is chosen", () => {
    expect(
      createInput("apuntes", "url", {
        ...values,
        url: "https://h/x",
        credentialId: "c1",
      })
    ).toMatchObject({ credentialId: "c1" })
    expect(
      createInput("apuntes", "url", {
        ...values,
        url: "https://h/x",
        credentialId: null,
      })
    ).not.toHaveProperty("credentialId")
  })

  test("an edit sends it only when it changes", () => {
    const withCredential = { ...stored, credentialId: "c1" }
    expect(
      updateInput(withCredential, { ...values, credentialId: "c1" })
    ).not.toHaveProperty("credentialId")
    expect(
      updateInput(withCredential, { ...values, credentialId: null })
    ).toMatchObject({ credentialId: null })
    expect(
      updateInput(stored, { ...values, credentialId: "c2" })
    ).toMatchObject({ credentialId: "c2" })
    expect(updateInput(stored, values)).not.toHaveProperty("credentialId")
  })

  test("a read of a typed URL carries the chosen credential", () => {
    expect(
      myBranchesSource(true, null, "https://git.example.com/x", "c1")
    ).toEqual({ url: "https://git.example.com/x", credentialId: "c1" })
    expect(myBranchesSource(true, null, "https://git.example.com/x")).toEqual({
      url: "https://git.example.com/x",
    })
  })
})

describe("sharing", () => {
  test("a new repository is shared with no one; a stored one with its organizations", () => {
    expect(sharedOrganizationIds(null)).toEqual([])
    expect(
      sharedOrganizationIds({
        ...stored,
        organizations: [
          { id: "org-acme", name: "Acme", slug: "acme", canEdit: true },
          { id: "org-equipo", name: "Equipo", slug: "equipo", canEdit: false },
        ],
      })
    ).toEqual(["org-acme", "org-equipo"])
  })
})

describe("editing through the MCP", () => {
  test("names the organizations that only read", () => {
    expect(readOnlyOrganizationIds(null)).toEqual([])
    expect(
      readOnlyOrganizationIds({
        ...stored,
        organizations: [
          { id: "org-acme", name: "Acme", slug: "acme", canEdit: true },
          { id: "org-equipo", name: "Equipo", slug: "equipo", canEdit: false },
        ],
      })
    ).toEqual(["org-equipo"])
  })

  test("a new repository is unlocked; a stored one keeps its lock", () => {
    expect(mcpEditingOf(null)).toBe(true)
    expect(mcpEditingOf({ ...stored, mcpEditing: false })).toBe(false)
  })
})

describe("a hosted repository", () => {
  const notas: MyRepository = {
    ...stored,
    slug: "notas",
    name: "Notas",
    url: "/git/notas.git",
    hosted: true,
    pushUrl: "https://docs.example.com/git/notas.git",
  }
  const values = { name: "Notas", url: "", ref: "main", path: "" }

  test("its source is hosted; an external or new one's is a URL", () => {
    expect(myRepositorySourceOf(notas)).toBe("hosted")
    expect(myRepositorySourceOf(stored)).toBe("url")
    expect(myRepositorySourceOf(null)).toBe("url")
  })

  test("a create sends hosted instead of a URL or a login", () => {
    expect(
      createInput("notas", "hosted", {
        ...values,
        url: "https://h/x",
        credentialId: "c1",
      })
    ).toEqual({
      slug: "notas",
      name: "Notas",
      hosted: true,
      ref: "main",
      path: "",
    })
  })

  test("an edit sends neither a URL nor a login", () => {
    expect(updateInput(notas, { ...values, name: "Mis notas" })).toEqual({
      slug: "notas",
      name: "Mis notas",
    })
  })

  test("a new one reads no branches; a stored one reads its own", () => {
    expect(myBranchesSource(true, null, "")).toBe(skipToken)
    expect(myBranchesSource(true, notas, "")).toEqual({ slug: "notas" })
  })
})
