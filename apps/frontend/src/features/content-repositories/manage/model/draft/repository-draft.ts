import { slugify } from "@/lib/text/slugify"

/** How long a form waits after typing before it reads the remote. */
export const URL_DEBOUNCE_MS = 500

/** What both repository forms hold about the repository itself. */
export type RepositoryDraft = {
  name: string
  slug: string
  /** The user typed the slug, so the name stops writing it. */
  slugTouched: boolean
  ref: string
  /** A chosen ref is never replaced by the remote's default branch. */
  refChosen: boolean
  contentPath: string
}

/** The stored fields a form starts from when it edits a repository. */
export type DraftedRepository = {
  name: string
  slug: string
  ref: string
  path: string
}

/** The form's starting values; an edited repository's ref counts as chosen. */
export function draftOf(repository: DraftedRepository | null): RepositoryDraft {
  if (repository === null) {
    return {
      name: "",
      slug: "",
      slugTouched: false,
      ref: "main",
      refChosen: false,
      contentPath: "",
    }
  }
  return {
    name: repository.name,
    slug: repository.slug,
    slugTouched: false,
    ref: repository.ref,
    refChosen: true,
    contentPath: repository.path,
  }
}

/** The slug follows the name until the user types it, and never on an edit. */
export function withName(
  draft: RepositoryDraft,
  name: string,
  editing: boolean
): RepositoryDraft {
  if (editing || draft.slugTouched) return { ...draft, name }
  return { ...draft, name, slug: slugify(name) }
}

export function withSlug(
  draft: RepositoryDraft,
  slug: string
): RepositoryDraft {
  return { ...draft, slug, slugTouched: true }
}

/** The user picked or typed a ref. */
export function withChosenRef(
  draft: RepositoryDraft,
  ref: string
): RepositoryDraft {
  return { ...draft, ref, refChosen: true }
}

/** The remote's default branch, offered while the user hasn't chosen. */
export function withSuggestedRef(
  draft: RepositoryDraft,
  ref: string
): RepositoryDraft {
  return { ...draft, ref }
}
