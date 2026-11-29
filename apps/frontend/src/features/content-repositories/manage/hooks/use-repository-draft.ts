import { useCallback, useEffect, useState } from "react"
import {
  type DraftedRepository,
  draftOf,
  withChosenRef,
  withName,
  withSlug,
  withSuggestedRef,
} from "@/features/content-repositories/manage/model/draft/repository-draft"

/**
 * The draft of a repository form, started again from `repository` (`null`
 * when creating one) every time the form opens.
 */
export function useRepositoryDraft(
  open: boolean,
  repository: DraftedRepository | null
) {
  const [draft, setDraft] = useState(() => draftOf(null))
  const editing = repository !== null

  useEffect(() => {
    if (!open) return
    setDraft(draftOf(repository))
  }, [open, repository])

  const setName = useCallback(
    (name: string) => {
      setDraft((current) => withName(current, name, editing))
    },
    [editing]
  )
  const setSlug = useCallback((slug: string) => {
    setDraft((current) => withSlug(current, slug))
  }, [])
  // `BranchRefField` suggests from an effect, so these two stay the same.
  const chooseRef = useCallback((ref: string) => {
    setDraft((current) => withChosenRef(current, ref))
  }, [])
  const suggestRef = useCallback((ref: string) => {
    setDraft((current) => withSuggestedRef(current, ref))
  }, [])
  const setContentPath = useCallback((contentPath: string) => {
    setDraft((current) => ({ ...current, contentPath }))
  }, [])

  return { draft, setName, setSlug, chooseRef, suggestRef, setContentPath }
}
