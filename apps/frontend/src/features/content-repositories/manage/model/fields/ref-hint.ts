/** What a branch read that failed says about it. */
type BranchFailure = { isError: boolean; error: Error | null }

function reasonOf(error: Error | null): string {
  if (error === null) return "error desconocido"
  return error.message
}

/**
 * What to say under the ref's text field. A hosted repository's wording
 * differs per screen, so the caller brings it.
 */
export function refHint(
  source: "url" | "hosted",
  branches: BranchFailure,
  hostedHint: string
): string {
  if (source === "hosted") return hostedHint
  if (branches.isError) {
    return `No se pudieron leer las ramas (${reasonOf(branches.error)}); escribe la rama, el tag o el commit.`
  }
  return "Rama, tag o commit que se descarga. Con la URL completa, se elige de una lista."
}
