/** A mutation that acts on one repository, named by its slug. */
export type SlugMutation = {
  isPending: boolean
  variables?: { slug: string } | undefined
}

/** Slug of the repository a pending mutation acts on, or `null`. */
export function pendingSlugOf(...mutations: SlugMutation[]): string | null {
  for (const mutation of mutations) {
    if (mutation.isPending && mutation.variables !== undefined) {
      return mutation.variables.slug
    }
  }
  return null
}
