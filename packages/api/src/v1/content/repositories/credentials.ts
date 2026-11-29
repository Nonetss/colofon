import type { ContentRepository } from "@nonete/db/schema"
import type { z } from "zod"
import { errors } from "#errors"
import {
  assertHostMatches,
  credentialById,
  credentialOwnedBy,
  UNREADABLE_MESSAGE,
  urlWithSavedCredential,
  withSavedAccess,
} from "#shared/git-credentials/access"
import type { contentInput } from "#v1/content/input"

// The saved git credential a repository clones with: chosen by its owner,
// checked against the URL's host, and put in the URL it is read from.

/** `message` of a credential that can't be used, as a client error. */
export function unusable(error: unknown): never {
  if (error instanceof Error && error.message === UNREADABLE_MESSAGE) {
    throw errors.PRECONDITION_FAILED({ message: UNREADABLE_MESSAGE })
  }
  throw error
}

/**
 * `url` with the caller's saved credential in it when one is chosen, else as
 * sent. The credential must be for the host of `url`.
 */
export async function urlWithChosenCredential(
  userId: string,
  url: string,
  credentialId: string | undefined
): Promise<string> {
  if (credentialId === undefined) return url
  const credential = await credentialOwnedBy(userId, credentialId)
  assertHostMatches(credential, url)
  try {
    return urlWithSavedCredential(credential, url)
  } catch (error) {
    return unusable(error)
  }
}

/** `row` with the credential it references put in its `url`. */
export async function accessibleRow(
  row: ContentRepository
): Promise<ContentRepository> {
  try {
    return await withSavedAccess(row)
  } catch (error) {
    return unusable(error)
  }
}

/** The credential `credentialId`, checked as the caller's and for `url`'s host. */
export async function chosenCredential(
  userId: string,
  url: string,
  credentialId: string
): Promise<string> {
  const credential = await credentialOwnedBy(userId, credentialId)
  assertHostMatches(credential, url)
  return credential.id
}

/** The `credentialId` column a create writes: none unless one is chosen. */
export async function createdCredential(
  userId: string,
  url: string,
  credentialId: string | undefined
): Promise<{ credentialId?: string }> {
  if (credentialId === undefined) return {}
  return { credentialId: await chosenCredential(userId, url, credentialId) }
}

/**
 * The `credentialId` column an edit writes: nothing when the edit leaves the
 * credential alone and the URL's host. A chosen credential must be the
 * caller's and for the URL's host; a kept one must still match a new URL.
 */
export async function credentialPatch(
  userId: string,
  row: ContentRepository,
  input: { url?: string; credentialId?: string | null }
): Promise<{ credentialId?: string | null }> {
  if (input.credentialId === null) return { credentialId: null }
  const url = input.url ?? row.url
  if (input.credentialId !== undefined) {
    return {
      credentialId: await chosenCredential(userId, url, input.credentialId),
    }
  }
  if (row.credentialId !== null && input.url !== undefined) {
    assertHostMatches(await credentialById(row.credentialId), url)
  }
  return {}
}

/** The credential column an admin edit writes; a hosted repository has none. */
export function editedCredential(
  userId: string,
  row: ContentRepository,
  input: z.infer<typeof contentInput.updateRepository>
): Promise<{ credentialId?: string | null }> {
  if (input.hosted === true) return Promise.resolve({ credentialId: null })
  return credentialPatch(userId, row, input)
}
