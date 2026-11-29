import { type SyntheticEvent, useEffect, useState } from "react"
import { SegmentedPicker } from "@/components/shared/form/choice/segmented-picker"
import { FormDialog } from "@/components/shared/form/dialog/form-dialog"
import { FormField } from "@/components/shared/form/field/field-label"
import { ContentRepositoryRefField } from "@/features/admin/content-repositories/components/content-repository-ref-field"
import {
  useContentRepositoryCreate,
  useContentRepositoryEditing,
  useContentRepositoryFolders,
  useContentRepositoryUpdate,
} from "@/features/admin/content-repositories/hooks/use-content-repositories"
import { branchesSource } from "@/features/admin/content-repositories/model/branches-source"
import {
  createInput,
  initialSource,
  mcpEditingOf,
  updateInput,
  urlRequired,
} from "@/features/admin/content-repositories/model/repository-form"
import type {
  ContentRepository,
  RepositorySource,
} from "@/features/admin/content-repositories/model/types"
import {
  ContentPathField,
  CredentialField,
  foldersInput,
  McpEditingField,
  type PreparedAccess,
  RepositoryIdentityFields,
  RepositoryUrlField,
  URL_DEBOUNCE_MS,
  useGitCredentialsList,
  useRepositoryAccess,
  useRepositoryDraft,
} from "@/features/content-repositories/manage"
import { useDebouncedValue } from "@/hooks/search/use-debounced-value"

interface ContentRepositoryFormDialogProps {
  /** The repository to edit, or `null` to create one. */
  repository: ContentRepository | null
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Create only hosted repositories: the source is fixed and not shown. */
  hostedOnly?: boolean
}

const SOURCE_OPTIONS = [
  { value: "url", label: "URL externa" },
  { value: "hosted", label: "Alojado en la plataforma" },
] as const satisfies readonly { value: RepositorySource; label: string }[]

function urlHintOf(repository: ContentRepository | null): string {
  if (repository === null || repository.hosted) {
    return "La dirección del repositorio, sin credenciales: https://host/org/repo.git"
  }
  return "Déjala vacía para mantener la actual, credenciales incluidas."
}

function dialogCopy(repository: ContentRepository | null, hostedOnly: boolean) {
  if (repository === null && hostedOnly) {
    return {
      title: "Nuevo repositorio alojado",
      description:
        "La plataforma guarda el repositorio y publica su contenido. Créalo y sube su historial con git push.",
      submitLabel: "Crear repositorio",
    }
  }
  if (repository === null) {
    return {
      title: "Nuevo repositorio",
      description:
        "Conecta un repositorio git de documentación o alójalo en la plataforma, que lo sincroniza tras cada push.",
      submitLabel: "Crear repositorio",
    }
  }
  return {
    title: "Editar repositorio",
    description: `El slug "${repository.slug}" no cambia: es el que usan los editores en su URL del catálogo.`,
    submitLabel: "Guardar",
  }
}

function urlPlaceholderOf(repository: ContentRepository | null): string {
  if (repository === null || repository.hosted) {
    return "https://git.example.com/org/docs.git"
  }
  return repository.url
}

function startingSource(
  repository: ContentRepository | null,
  hostedOnly: boolean
): RepositorySource {
  if (hostedOnly) return "hosted"
  return initialSource(repository)
}

/** A hosted repository has no login; a URL one is prepared by the form. */
async function preparedAccess(
  source: RepositorySource,
  access: ReturnType<typeof useRepositoryAccess>,
  url: string
): Promise<PreparedAccess> {
  if (source === "hosted") return { url: url.trim(), credentialId: undefined }
  return access.prepare()
}

function sourceHint(
  repository: ContentRepository | null,
  source: RepositorySource
): string {
  if (source === "url") {
    return "La plataforma clona el repositorio y lo sincroniza cada cinco minutos."
  }
  if (repository !== null && !repository.hosted) {
    return "El contenido pasa a leerse del repositorio de la plataforma: sube su historial con git push. La URL externa deja de usarse."
  }
  return "La plataforma guarda el repositorio. Cualquiera que llegue a la plataforma puede clonarlo y hacer push, sin credenciales."
}

export function ContentRepositoryFormDialog({
  repository,
  open,
  onOpenChange,
  hostedOnly = false,
}: ContentRepositoryFormDialogProps) {
  const createRepository = useContentRepositoryCreate()
  const updateRepository = useContentRepositoryUpdate()
  const setEditing = useContentRepositoryEditing()
  const isEditing = repository !== null
  const copy = dialogCopy(repository, hostedOnly)

  const { draft, setName, setSlug, chooseRef, suggestRef, setContentPath } =
    useRepositoryDraft(open, repository)
  const { name, slug, ref, refChosen, contentPath } = draft
  const [source, setSource] = useState<RepositorySource>("url")
  const [url, setUrl] = useState("")
  const [mcpEditing, setMcpEditing] = useState(true)

  useEffect(() => {
    if (!open) return
    setSource(startingSource(repository, hostedOnly))
    setUrl("")
    setMcpEditing(mcpEditingOf(repository))
  }, [open, repository, hostedOnly])

  const credentials = useGitCredentialsList()
  const access = useRepositoryAccess({
    open,
    repository,
    credentials: credentials.data,
    url,
  })
  const debouncedUrl = useDebouncedValue(access.readUrl, URL_DEBOUNCE_MS)
  const debouncedRef = useDebouncedValue(ref, URL_DEBOUNCE_MS)
  const folders = useContentRepositoryFolders(
    foldersInput(
      branchesSource(
        open,
        repository,
        source,
        debouncedUrl,
        access.readCredentialId
      ),
      debouncedRef
    )
  )

  const isPending =
    createRepository.isPending ||
    updateRepository.isPending ||
    setEditing.isPending

  const handleOpenChange = (next: boolean) => {
    if (isPending) return
    onOpenChange(next)
  }

  const saveRepository = (values: Parameters<typeof createInput>[1]) => {
    if (repository !== null)
      return updateRepository.mutateAsync(updateInput(repository, values))
    return createRepository.mutateAsync(createInput(slug, values))
  }

  const handleSubmit = async (e: SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault()
    const prepared = await preparedAccess(source, access, url)
    const values = {
      source,
      name: name.trim(),
      url: prepared.url,
      ref: ref.trim(),
      path: contentPath.trim(),
      credentialId: prepared.credentialId,
    }
    const saved = await saveRepository(values)
    if (mcpEditing !== mcpEditingOf(repository)) {
      await setEditing.mutateAsync({ slug: saved.slug, enabled: mcpEditing })
    }
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={handleOpenChange}
      title={copy.title}
      description={copy.description}
      onSubmit={handleSubmit}
      isPending={isPending}
      submitLabel={copy.submitLabel}
      className="sm:max-w-2xl"
    >
      <RepositoryIdentityFields
        idPrefix="content-repository"
        name={name}
        slug={slug}
        editing={isEditing}
        slugHint="Va al final de la URL del catálogo. No se puede cambiar después."
        onNameChange={setName}
        onSlugChange={setSlug}
      />
      {!hostedOnly && (
        <FormField label="Origen" hint={sourceHint(repository, source)}>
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
          id="content-repository-url"
          value={url}
          onChange={setUrl}
          hint={urlHintOf(repository)}
          placeholder={urlPlaceholderOf(repository)}
          required={urlRequired(repository, source) || access.needsUrl}
        />
      )}
      {source === "url" && (
        <CredentialField
          access={access}
          editing={repository !== null && !repository.hosted}
        />
      )}
      <ContentRepositoryRefField
        open={open}
        repository={repository}
        source={source}
        url={access.readUrl}
        credentialId={access.readCredentialId}
        value={ref}
        onChange={chooseRef}
        onSuggest={suggestRef}
        chosen={refChosen}
      />
      <ContentPathField
        value={contentPath}
        onChange={setContentPath}
        folders={folders}
      />
      <McpEditingField
        id="content-repository-mcp-editing"
        checked={mcpEditing}
        onCheckedChange={setMcpEditing}
        hosted={source === "hosted"}
      />
    </FormDialog>
  )
}
