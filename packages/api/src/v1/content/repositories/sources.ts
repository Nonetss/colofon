import { rm } from "node:fs/promises"
import { hostedFolder, type RemoteCheck } from "@nonete/content"
import type { ContentRepository } from "@nonete/db/schema"
import type { z } from "zod"
import { errors } from "#errors"
import { assertFound } from "#shared/procedures/not-found"
import { gitSourceOf, hostedMarkerOf, isHosted } from "#v1/content/git/hosting"
import type { contentInput } from "#v1/content/input"
import {
  accessibleRow,
  urlWithChosenCredential,
} from "#v1/content/repositories/credentials"
import {
  findOwned,
  findRow,
  REPOSITORY_NOT_FOUND,
} from "#v1/content/repositories/store"

// What a repository is read from and what a write stores as its source:
// the URL sent, a stored repository's URL with its credential, or a hosted
// one's bare repository.

/** Whether `saved` clones from somewhere other than `before` did. */
export function changesClone(
  before: ContentRepository,
  saved: ContentRepository
) {
  return (
    saved.url !== before.url ||
    saved.ref !== before.ref ||
    saved.credentialId !== before.credentialId
  )
}

/** The `url` a new repository stores: the one sent, or the hosted marker. */
export function createdUrlOf(input: {
  slug: string
  url?: string
  hosted?: true
}): string {
  if (input.hosted === true) return hostedMarkerOf(input.slug)
  if (input.url !== undefined) return input.url
  throw errors.BAD_REQUEST({ message: "Send either url or hosted" })
}

/** The `url` an edit stores, `undefined` when it keeps the stored one. */
export function editedUrlOf(
  input: z.infer<typeof contentInput.updateRepository>
): string | undefined {
  if (input.hosted === true) return hostedMarkerOf(input.slug)
  return input.url
}

export type RepositorySourcesOptions = {
  /** Folder holding the bare repository of each hosted repository. */
  hostedRoot: string
  /** Vets a user's remote before its branches are read. */
  checkRemote: (url: string) => Promise<RemoteCheck>
}

/** Where each listing reads a repository from, over `hostedRoot`. */
export function createRepositorySources({
  hostedRoot,
  checkRemote,
}: RepositorySourcesOptions) {
  /**
   * What `listBranches` reads: the URL sent, or a stored repository's
   * source, credentials included, which the client never sees.
   */
  async function branchesSourceOf(
    userId: string,
    input: z.infer<typeof contentInput.listBranches>
  ): Promise<string> {
    if (input.url !== undefined) {
      return urlWithChosenCredential(userId, input.url, input.credentialId)
    }
    if (input.slug === undefined) {
      throw errors.BAD_REQUEST({ message: "Send either url or slug" })
    }
    const row = assertFound(
      await findRow(input.slug, "platform"),
      REPOSITORY_NOT_FOUND
    )
    return gitSourceOf(await accessibleRow(row), hostedRoot)
  }

  /**
   * What `listContentFolders` reads: the URL sent, or a stored repository's
   * source, credentials included, and whether that is a bare repository.
   */
  async function foldersSourceOf(
    userId: string,
    input: z.infer<typeof contentInput.listContentFolders>
  ): Promise<{ source: string; bare: boolean }> {
    if (input.url !== undefined) {
      const source = await urlWithChosenCredential(
        userId,
        input.url,
        input.credentialId
      )
      return { source, bare: false }
    }
    if (input.slug === undefined) {
      throw errors.BAD_REQUEST({ message: "Send either url or slug" })
    }
    const row = assertFound(
      await findRow(input.slug, "platform"),
      REPOSITORY_NOT_FOUND
    )
    return {
      source: gitSourceOf(await accessibleRow(row), hostedRoot),
      bare: isHosted(row),
    }
  }

  /**
   * The bare repository folder of the hosted repository `slug`. An external
   * one is as unknown as a missing one. Never created here: reads don't
   * write.
   */
  async function hostedFolderOf(slug: string): Promise<string> {
    const row = await findRow(slug, "platform")
    if (row === undefined || !isHosted(row)) {
      throw errors.NOT_FOUND({ message: REPOSITORY_NOT_FOUND })
    }
    return gitSourceOf(row, hostedRoot)
  }

  /**
   * What the owner's branch and folder listings read: the URL sent, an owned
   * external repository's URL, or an owned hosted one's bare repository,
   * which has no remote to vet.
   */
  async function ownSourceOf(
    userId: string,
    input: { url?: string; credentialId?: string; slug?: string }
  ): Promise<{ source: string; hosted: boolean }> {
    if (input.url !== undefined) {
      const source = await urlWithChosenCredential(
        userId,
        input.url,
        input.credentialId
      )
      return { source, hosted: false }
    }
    if (input.slug === undefined) {
      throw errors.BAD_REQUEST({ message: "Send either url or slug" })
    }
    const row = assertFound(
      await findOwned(input.slug, userId),
      REPOSITORY_NOT_FOUND
    )
    return storedSourceOf(row)
  }

  /**
   * What a stored repository is read from: its URL with the credential it
   * uses, or its bare repository when hosted, which has no remote to vet.
   */
  async function storedSourceOf(
    row: ContentRepository
  ): Promise<{ source: string; hosted: boolean }> {
    if (isHosted(row)) {
      return { source: gitSourceOf(row, hostedRoot), hosted: true }
    }
    return { source: (await accessibleRow(row)).url, hosted: false }
  }

  /** Refuses a remote of the owner's listings that is not allowed. */
  async function assertAllowedRemote(url: string) {
    const checked = await checkRemote(url)
    if (!checked.ok) {
      throw errors.BAD_REQUEST({ message: "Esa dirección no está permitida" })
    }
  }

  /** Deletes the bare repository of `row` when it is hosted. */
  async function removeHostedFolder(row: ContentRepository) {
    if (!isHosted(row)) return
    await rm(hostedFolder(hostedRoot, row.id), {
      recursive: true,
      force: true,
    })
  }

  return {
    branchesSourceOf,
    foldersSourceOf,
    hostedFolderOf,
    ownSourceOf,
    storedSourceOf,
    assertAllowedRemote,
    removeHostedFolder,
  }
}

export type RepositorySources = ReturnType<typeof createRepositorySources>
