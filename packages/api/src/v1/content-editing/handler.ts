import path from "node:path"
import {
  type ChangeCheck,
  type ChangeProblem,
  type CommitResult,
  checkChange,
  checkContent,
  contentFileAccess,
  openWorkspace,
  type PushResult,
  publicUrl,
  type RemoteCheck,
  type Workspace,
} from "@nonete/content"
import type { ContentRepository } from "@nonete/db/schema"
import type { z } from "zod"
import { type Context, getRequestLogger } from "#context"
import { errors } from "#errors"
import { viewerOf } from "#shared/api-keys/request"
import { withSavedAccess } from "#shared/git-credentials/access"
import { assertFound } from "#shared/procedures/not-found"
import { usesApiKey } from "#shared/procedures/session"
import { audienceOfUser, type ContentReader } from "#v1/content/clones/reader"
import { gitSourceOf, isHosted } from "#v1/content/git/hosting"
import { checkUserRemoteWithTrusted } from "#v1/content/git/trusted-hosts"
import {
  EDITING_MESSAGES,
  editingProblem,
} from "#v1/content/repositories/editing"
import { findRow, sharedRepositoriesOf } from "#v1/content/repositories/store"
import type { contentEditingInput } from "#v1/content-editing/input"
import type { contentEditingOutput } from "#v1/content-editing/output"

// Editing a repository's content: each call works on a throwaway checkout of
// its branch, and a commit is validated before it is pushed with the
// repository's own login, in the name of the person calling.

const NOT_FOUND_MESSAGE = "Repositorio de contenido no encontrado"

const NOT_A_BRANCH_MESSAGE =
  "Solo se puede editar una rama: la referencia del repositorio no es una rama"

const NOT_A_FOLDER_MESSAGE =
  "La carpeta del contenido no es una carpeta del repositorio"

const MOVED_MESSAGE =
  "La rama ha cambiado desde que se leyó: vuelve a leer los archivos y repite el cambio"

const NO_SITE_MESSAGE =
  "La carpeta del contenido no tiene doc.config.yaml: solo su propietario puede crear el sitio"

const NOT_ALLOWED_PATH_MESSAGE = "No es un archivo de contenido"

const CHANGE_MESSAGES: Record<ChangeProblem, string> = {
  "not-writable": "No es un archivo de contenido que se pueda escribir",
  "not-a-file": "En esa ruta no puede haber un archivo",
  missing: "El archivo no existe",
  binary: "No es un archivo de texto",
  "too-large": "El archivo supera el tamaño máximo",
  "text-not-found": "El texto a sustituir no está en el archivo",
  "text-repeated":
    "El texto a sustituir aparece más de una vez: incluye más contexto",
}

const COMMIT_MESSAGES = {
  unchanged: "Los cambios no modifican nada",
  "empty-message": "El mensaje del commit está vacío",
}

/** Problems named in the refusal of a change that breaks the site. */
const MAX_NAMED_PROBLEMS = 10

type Caller = NonNullable<Context["user"]>

function requireUser(context: Context): Caller {
  if (context.user === null) throw errors.UNAUTHORIZED()
  return context.user
}

/** Runs the tasks of one key one after another. */
function createQueue() {
  const tails = new Map<string, Promise<void>>()
  return async <T>(key: string, task: () => Promise<T>): Promise<T> => {
    const previous = tails.get(key)
    const { promise, resolve } = Promise.withResolvers<void>()
    tails.set(key, promise)
    try {
      if (previous !== undefined) await previous
      return await task()
    } finally {
      resolve()
      if (tails.get(key) === promise) tails.delete(key)
    }
  }
}

/** The repository `slug`, which the caller reads and may edit. */
async function editableRepository(
  context: Context,
  slug: string
): Promise<ContentRepository> {
  const user = requireUser(context)
  const audience = await audienceOfUser(viewerOf(context), {
    sharedWith: sharedRepositoriesOf,
  })
  const row = assertFound(await findRow(slug, audience), NOT_FOUND_MESSAGE)
  const problem = await editingProblem(user, row, viewerOf(context))
  if (problem !== undefined) {
    throw errors.FORBIDDEN({ message: EDITING_MESSAGES[problem] })
  }
  return row
}

/** Whether `user` may start a site where there is none. */
function mayCreateSite(user: Caller, row: ContentRepository): boolean {
  if (row.ownerId === null) return user.role === "admin"
  return row.ownerId === user.id
}

function assertApplied(
  result: Awaited<ReturnType<Workspace["apply"]>>
): asserts result is { ok: true } {
  if (result.ok) return
  throw errors.BAD_REQUEST({
    message: `${result.path}: ${CHANGE_MESSAGES[result.problem]}`,
  })
}

function assertPublishable(
  change: ChangeCheck
): asserts change is Extract<ChangeCheck, { ok: true }> {
  if (change.ok) return
  const named = change.problems
    .slice(0, MAX_NAMED_PROBLEMS)
    .map((problem) => `${problem.file}: ${problem.message}`)
    .join("; ")
  throw errors.BAD_REQUEST({
    message: `El cambio dejaría el sitio sin poder publicarse: ${named}`,
  })
}

function assertCommitted(
  result: CommitResult
): asserts result is Extract<CommitResult, { ok: true }> {
  if (result.ok) return
  throw errors.BAD_REQUEST({ message: COMMIT_MESSAGES[result.reason] })
}

/**
 * What a rejected push of `repository` tells the caller to check: its token's
 * permission, or that it has no login at all. A hosted one needs none.
 */
export function pushFailureMessage(
  repository: Pick<ContentRepository, "slug" | "url" | "credentialId">,
  error: string
): string {
  if (isHosted(repository)) return `No se pudo subir el commit: ${error}`
  // `publicUrl` only rewrites a URL that carries a login.
  const hasLogin =
    repository.credentialId !== null ||
    publicUrl(repository.url) !== repository.url
  if (hasLogin) {
    return `No se pudo subir el commit (comprueba que el token tenga permiso de escritura): ${error}`
  }
  return `El repositorio no tiene ninguna credencial de git: guarda una con permiso de escritura y asígnasela. Que sea público solo permite leerlo. ${error}`
}

function assertPushed(result: PushResult, repository: ContentRepository) {
  if (result.ok) return
  if (result.reason === "moved") {
    throw errors.CONFLICT({ message: MOVED_MESSAGE })
  }
  throw errors.BAD_GATEWAY({
    message: pushFailureMessage(repository, result.error),
  })
}

export type ContentEditingOptions = {
  reader: Pick<ContentReader, "sync">
  /** Folder holding the bare repository of each hosted repository. */
  hostedRoot: string
  /** Vets a user's remote before it is cloned; tests replace it. */
  checkRemote?: (url: string) => Promise<RemoteCheck>
}

/** The content editing handler; tests build one with fakes. */
export function createContentEditingHandler(options: ContentEditingOptions) {
  const {
    reader,
    hostedRoot,
    checkRemote = checkUserRemoteWithTrusted,
  } = options
  const oneAtATime = createQueue()

  /** What git clones `row` from, with its login, once its remote is vetted. */
  async function sourceOf(
    row: ContentRepository
  ): Promise<{ url: string; httpsOnly: boolean }> {
    if (isHosted(row)) {
      return { url: gitSourceOf(row, hostedRoot), httpsOnly: false }
    }
    const accessible = await withSavedAccess(row).catch((error: unknown) => {
      if (!(error instanceof Error)) throw error
      throw errors.PRECONDITION_FAILED({ message: error.message })
    })
    // A user's remote, as for its syncs; an admin's is trusted.
    if (row.ownerId === null) {
      return { url: accessible.url, httpsOnly: false }
    }
    const checked = await checkRemote(accessible.url)
    if (!checked.ok) {
      throw errors.BAD_REQUEST({ message: "Esa dirección no está permitida" })
    }
    return { url: accessible.url, httpsOnly: true }
  }

  /** Runs `task` on a new checkout of `row`'s branch, removed afterwards. */
  async function withWorkspace<T>(
    row: ContentRepository,
    task: (workspace: Workspace) => Promise<T>
  ): Promise<T> {
    const source = await sourceOf(row)
    const opened = await openWorkspace({ ...source, branch: row.ref })
    if (!opened.ok) {
      if (opened.reason === "not-a-branch") {
        throw errors.CONFLICT({ message: NOT_A_BRANCH_MESSAGE })
      }
      throw errors.BAD_GATEWAY({ message: opened.error })
    }
    const { workspace } = opened
    try {
      if (!workspace.holdsFolder(row.contentPath)) {
        throw errors.CONFLICT({ message: NOT_A_FOLDER_MESSAGE })
      }
      return await task(workspace)
    } finally {
      await workspace.remove()
    }
  }

  /** Brings the site to `commit`; why it couldn't, without failing. */
  async function syncTo(
    row: ContentRepository,
    commit: string
  ): Promise<{ synced: boolean; syncError: string | null }> {
    try {
      let result = await reader.sync(row)
      // A sync already running when the push landed misses it.
      if (result.ok && result.commit !== commit) {
        result = await reader.sync(row)
      }
      if (!result.ok) return { synced: false, syncError: result.error }
      return { synced: true, syncError: null }
    } catch (error) {
      if (!(error instanceof Error)) throw error
      return { synced: false, syncError: error.message }
    }
  }

  return {
    async listSourceFiles({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentEditingInput.listSourceFiles>
    }): Promise<z.infer<typeof contentEditingOutput.listSourceFiles>> {
      const row = await editableRepository(context, input.slug)
      return withWorkspace(row, async (workspace) => ({
        branch: row.ref,
        head: workspace.head,
        ...workspace.list(row.contentPath),
      }))
    },

    async readSourceFiles({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentEditingInput.readSourceFiles>
    }): Promise<z.infer<typeof contentEditingOutput.readSourceFiles>> {
      const row = await editableRepository(context, input.slug)
      const outside = input.paths.filter(
        (file) => contentFileAccess(file) === "none"
      )
      if (outside.length > 0) {
        throw errors.BAD_REQUEST({
          message: `${NOT_ALLOWED_PATH_MESSAGE}: ${outside.join(", ")}`,
        })
      }
      return withWorkspace(row, async (workspace) => {
        const read = await workspace.read(row.contentPath, input.paths)
        const files: z.infer<
          typeof contentEditingOutput.readSourceFiles
        >["files"] = []
        const missing: string[] = []
        for (const file of read) {
          if (file.kind === "missing") missing.push(file.path)
          else files.push({ ...file, kind: file.kind })
        }
        if (missing.length > 0) {
          throw errors.NOT_FOUND({
            message: `No existe en la rama: ${missing.join(", ")}`,
          })
        }
        return { branch: row.ref, head: workspace.head, files }
      })
    },

    async commitChanges({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentEditingInput.commitChanges>
    }): Promise<z.infer<typeof contentEditingOutput.commitChanges>> {
      const user = requireUser(context)
      const row = await editableRepository(context, input.slug)
      return oneAtATime(row.id, async () => {
        const published = await withWorkspace(row, async (workspace) => {
          const base = input.base ?? null
          if (base !== workspace.head) {
            throw errors.CONFLICT({ message: MOVED_MESSAGE })
          }
          const root = path.join(workspace.root, row.contentPath)
          const before = await checkContent(root)
          if (!before.configured && !mayCreateSite(user, row)) {
            throw errors.FORBIDDEN({ message: NO_SITE_MESSAGE })
          }
          assertApplied(await workspace.apply(row.contentPath, input.changes))
          const change = checkChange(before, await checkContent(root))
          assertPublishable(change)
          const committed = await workspace.commit(input.message, {
            name: user.name,
            email: user.email,
          })
          assertCommitted(committed)
          assertPushed(await workspace.push(), row)
          return { commit: committed.commit, problems: change.introduced }
        })
        const apiKeyId = usesApiKey(context) ? context.session?.id : null
        getRequestLogger(context)?.info(
          {
            repository: row.slug,
            commit: published.commit,
            userId: user.id,
            apiKeyId,
          },
          "Content committed"
        )
        return {
          branch: row.ref,
          ...published,
          ...(await syncTo(row, published.commit)),
        }
      })
    },
  }
}
