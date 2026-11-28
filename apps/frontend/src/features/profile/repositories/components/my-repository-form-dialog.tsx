import { type SyntheticEvent, useEffect, useState } from "react"
import { FormField } from "@/components/shared/form/field-label"
import { FormDialog } from "@/components/shared/form/form-dialog"
import { SegmentedPicker } from "@/components/shared/form/segmented-picker"
import {
  BranchRefField,
  ContentPathField,
  CredentialField,
  foldersInput,
  RepositoryIdentityFields,
  RepositoryUrlField,
  refHint,
  URL_DEBOUNCE_MS,
  useGitCredentialsList,
  useRepositoryAccess,
  useRepositoryDraft,
} from "@/features/content-repositories/manage"
import {
  SharingField,
  sameOrganizations,
} from "@/features/profile/organizations"
import {
  useMyRepositoryBranches,
  useMyRepositoryCreate,
  useMyRepositoryFolders,
  useMyRepositoryShare,
  useMyRepositoryUpdate,
} from "@/features/profile/repositories/hooks/use-my-repositories"
import {
  createInput,
  type MyRepositoryFormValues,
  type MyRepositorySource,
  myBranchesSource,
  myRepositorySourceOf,
  sharedOrganizationIds,
  updateInput,
} from "@/features/profile/repositories/model/repository-form"
import type { MyRepository } from "@/features/profile/repositories/model/types"
import { useDebouncedValue } from "@/hooks/use-debounced-value"

interface MyRepositoryFormDialogProps {
  /** The repository to edit, or `null` to add one. */
  repository: MyRepository | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

const HOSTED_REF_HINT =
  "Rama que se publica: cada push a ella actualiza el contenido. Hasta el primer push, escríbela."

const SOURCE_OPTIONS = [
  { value: "url", label: "Repositorio externo" },
  { value: "hosted", label: "Alojado en la plataforma" },
] as const satisfies readonly { value: MyRepositorySource; label: string }[]

function sourceHint(source: MyRepositorySource): string {
  if (source === "url") {
    return "La plataforma lo descarga de su URL y lo sincroniza cada cinco minutos."
  }
  return "La plataforma guarda el repositorio: súbelo con git push a la URL que verás en su tarjeta. Por ahora esa URL no pide credenciales: cualquiera que la conozca puede clonarlo y hacer push."
}

function dialogDescription(repository: MyRepository | null): string {
  if (repository !== null) {
    return `El slug "${repository.slug}" no cambia: es la dirección de sus páginas.`
  }
  return "Solo tú y las organizaciones con las que lo compartas veréis sus páginas."
}

function urlPlaceholderOf(repository: MyRepository | null): string {
  if (repository === null) return "https://github.com/usuario/docs.git"
  return repository.url
}

function urlHintOf(repository: MyRepository | null): string {
  if (repository === null) {
    return "La dirección https del repositorio, sin credenciales: https://host/org/repo.git"
  }
  return "Déjala vacía para mantener la actual, token incluido."
}

export function MyRepositoryFormDialog({
  repository,
  open,
  onOpenChange,
}: MyRepositoryFormDialogProps) {
  const createRepository = useMyRepositoryCreate()
  const updateRepository = useMyRepositoryUpdate()
  const shareRepository = useMyRepositoryShare()
  const isEditing = repository !== null
  const title = isEditing ? "Editar repositorio" : "Añadir repositorio"
  const submitLabel = isEditing ? "Guardar" : "Añadir"

  const { draft, setName, setSlug, chooseRef, suggestRef, setContentPath } =
    useRepositoryDraft(open, repository)
  const { name, slug, ref, refChosen, contentPath } = draft
  const [source, setSource] = useState<MyRepositorySource>("url")
  const [url, setUrl] = useState("")
  const [organizationIds, setOrganizationIds] = useState<string[]>([])

  useEffect(() => {
    if (!open) return
    setSource(myRepositorySourceOf(repository))
    setUrl("")
    setOrganizationIds(sharedOrganizationIds(repository))
  }, [open, repository])

  const credentials = useGitCredentialsList()
  const access = useRepositoryAccess({
    open,
    repository,
    credentials: credentials.data,
    url,
  })
  const debouncedUrl = useDebouncedValue(access.readUrl, URL_DEBOUNCE_MS)
  const branches = useMyRepositoryBranches(
    myBranchesSource(open, repository, debouncedUrl, access.readCredentialId)
  )

  const debouncedRef = useDebouncedValue(ref, URL_DEBOUNCE_MS)
  const folders = useMyRepositoryFolders(
    foldersInput(
      myBranchesSource(open, repository, debouncedUrl, access.readCredentialId),
      debouncedRef
    )
  )

  const isPending =
    createRepository.isPending ||
    updateRepository.isPending ||
    shareRepository.isPending

  const handleOpenChange = (next: boolean) => {
    if (isPending) return
    onOpenChange(next)
  }

  const saveRepository = (values: MyRepositoryFormValues) => {
    if (repository !== null)
      return updateRepository.mutateAsync(updateInput(repository, values))
    return createRepository.mutateAsync(createInput(slug, source, values))
  }

  // A hosted repository has no URL and no login to prepare.
  const preparedAccess = () => {
    if (source === "hosted")
      return Promise.resolve({ url: "", credentialId: undefined })
    return access.prepare()
  }

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    const prepared = await preparedAccess()
    const values = {
      name: name.trim(),
      url: prepared.url,
      ref: ref.trim(),
      path: contentPath.trim(),
      credentialId: prepared.credentialId,
    }
    const saved = await saveRepository(values)
    if (
      !sameOrganizations(sharedOrganizationIds(repository), organizationIds)
    ) {
      await shareRepository.mutateAsync({
        slug: saved.slug,
        organizationIds,
      })
    }
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={dialogDescription(repository)}
      onSubmit={handleSubmit}
      isPending={isPending}
      submitLabel={submitLabel}
      className="sm:max-w-2xl"
    >
      <RepositoryIdentityFields
        idPrefix="my-repository"
        name={name}
        slug={slug}
        editing={isEditing}
        slugHint="Va al principio de la dirección de sus páginas. No se puede cambiar después."
        onNameChange={setName}
        onSlugChange={setSlug}
      />
      {!isEditing && (
        <FormField label="Origen" hint={sourceHint(source)}>
          <SegmentedPicker
            label="Origen del repositorio"
            options={SOURCE_OPTIONS}
            value={source}
            onChange={setSource}
            columns={2}
          />
        </FormField>
      )}
      {source === "url" && (
        <RepositoryUrlField
          id="my-repository-url"
          value={url}
          onChange={setUrl}
          hint={urlHintOf(repository)}
          placeholder={urlPlaceholderOf(repository)}
          required={!isEditing || access.needsUrl}
        />
      )}
      {source === "url" && (
        <CredentialField access={access} editing={isEditing} />
      )}
      <BranchRefField
        branches={branches}
        value={ref}
        onChange={chooseRef}
        onSuggest={suggestRef}
        chosen={refChosen}
        textHint={refHint(source, branches, HOSTED_REF_HINT)}
      />
      <ContentPathField
        value={contentPath}
        onChange={setContentPath}
        folders={folders}
      />
      <SharingField
        value={organizationIds}
        onChange={setOrganizationIds}
        hint="Sus miembros lo leen como tú, mientras sigas en la organización. Solo tú lo editas."
        emptyText="No perteneces a ninguna organización, así que solo tú lo lees."
      />
    </FormDialog>
  )
}
