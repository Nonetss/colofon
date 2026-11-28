import { skipToken } from "@tanstack/react-query"
import type {
  CreateMyRepositoryInput,
  MyRepository,
  UpdateMyRepositoryInput,
} from "@/features/profile/repositories/model/types"

/** The repository form's fields, trimmed. */
export type MyRepositoryFormValues = {
  name: string
  url: string
  ref: string
  /** The content folder of the git repository; empty is its root. */
  path: string
  /** The saved login: `null` removes it, `undefined` leaves it. */
  credentialId?: string | null
}

/** Where a repository's content comes from; fixed once it is created. */
export type MyRepositorySource = "url" | "hosted"

/** The source of `repository`; a new one starts as an external URL. */
export function myRepositorySourceOf(
  repository: MyRepository | null
): MyRepositorySource {
  if (repository?.hosted === true) return "hosted"
  return "url"
}

/** What a create sends: the URL and its login, or `hosted` instead. */
export function createInput(
  slug: string,
  source: MyRepositorySource,
  values: MyRepositoryFormValues
): CreateMyRepositoryInput {
  if (source === "hosted") {
    return {
      slug,
      name: values.name,
      hosted: true,
      ref: values.ref,
      path: values.path,
    }
  }
  return {
    slug,
    name: values.name,
    url: values.url,
    ref: values.ref,
    path: values.path,
    ...(typeof values.credentialId === "string" && {
      credentialId: values.credentialId,
    }),
  }
}

/**
 * What an edit sends: only the fields that changed. An empty URL keeps the
 * stored one, token included, since the list only shows it masked.
 */
export function updateInput(
  repository: MyRepository,
  values: MyRepositoryFormValues
): UpdateMyRepositoryInput {
  return {
    slug: repository.slug,
    ...(values.name !== repository.name && { name: values.name }),
    ...(values.url !== "" && { url: values.url }),
    ...(values.ref !== repository.ref && { ref: values.ref }),
    ...(values.path !== repository.path && { path: values.path }),
    ...(values.credentialId !== undefined &&
      values.credentialId !== repository.credentialId && {
        credentialId: values.credentialId,
      }),
  }
}

/** The ids of the organizations `repository` is shared with; none for a new one. */
export function sharedOrganizationIds(
  repository: MyRepository | null
): string[] {
  if (repository === null) return []
  return repository.organizations.map((organization) => organization.id)
}

/** The ids of the organizations that only read `repository`. */
export function readOnlyOrganizationIds(
  repository: MyRepository | null
): string[] {
  if (repository === null) return []
  return repository.organizations
    .filter((organization) => !organization.canEdit)
    .map((organization) => organization.id)
}

/** Whether `repository` is unlocked for the MCP; a new one is. */
export function mcpEditingOf(repository: MyRepository | null): boolean {
  if (repository === null) return true
  return repository.mcpEditing
}

/** What `listMyBranches` reads: a typed URL or one of the user's own. */
export type MyBranchesSource =
  | { url: string; credentialId?: string }
  | { slug: string }

function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Where the form reads the branches from: the URL being typed once it is a
 * complete https URL; while editing with the URL left empty, the stored
 * repository (whose URL, token included, the client never sees, or the
 * platform's own copy of a hosted one). A new hosted repository has no URL
 * and no branches until its first push, so nothing is read.
 */
export function myBranchesSource(
  open: boolean,
  repository: MyRepository | null,
  url: string,
  credentialId?: string
): MyBranchesSource | typeof skipToken {
  if (!open) return skipToken
  if (isHttpsUrl(url)) {
    if (credentialId === undefined) return { url }
    return { url, credentialId }
  }
  if (repository !== null && url === "") return { slug: repository.slug }
  return skipToken
}
