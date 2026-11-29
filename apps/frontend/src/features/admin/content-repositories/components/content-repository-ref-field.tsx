import { useContentRepositoryBranches } from "@/features/admin/content-repositories/hooks/use-content-repositories"
import { branchesSource } from "@/features/admin/content-repositories/model/branches-source"
import type {
  ContentRepository,
  RepositorySource,
} from "@/features/admin/content-repositories/model/types"
import {
  BranchRefField,
  refHint,
  URL_DEBOUNCE_MS,
} from "@/features/content-repositories/manage"
import { useDebouncedValue } from "@/hooks/search/use-debounced-value"

const HOSTED_REF_HINT =
  "Rama que se publica: cada push a ella actualiza el contenido."

interface ContentRepositoryRefFieldProps {
  open: boolean
  /** The repository being edited, or `null` when creating one. */
  repository: ContentRepository | null
  /** Where the repository's history lives, as chosen in the form. */
  source: RepositorySource
  /** The URL field as typed; its branches are read once it is complete. */
  url: string
  /** The saved credential chosen for the typed URL, if any. */
  credentialId: string | undefined
  value: string
  /** The user picked or typed a ref. */
  onChange: (ref: string) => void
  /** The remote's default branch, offered while the user hasn't chosen. */
  onSuggest: (ref: string) => void
  /** Whether the user already chose a ref, so a suggestion never replaces it. */
  chosen: boolean
}

/**
 * The ref of a repository in the admin form: the branches come from the typed
 * URL, the stored repository or the hosted one.
 */
export function ContentRepositoryRefField({
  open,
  repository,
  source,
  url,
  credentialId,
  value,
  onChange,
  onSuggest,
  chosen,
}: ContentRepositoryRefFieldProps) {
  const debouncedUrl = useDebouncedValue(url.trim(), URL_DEBOUNCE_MS)
  const branches = useContentRepositoryBranches(
    branchesSource(open, repository, source, debouncedUrl, credentialId)
  )
  return (
    <BranchRefField
      branches={branches}
      value={value}
      onChange={onChange}
      onSuggest={onSuggest}
      chosen={chosen}
      textHint={refHint(source, branches, HOSTED_REF_HINT)}
    />
  )
}
