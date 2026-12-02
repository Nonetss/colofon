import {
  listContentFolders,
  listRemoteBranches,
  readFile,
  readFolder,
} from "@nonete/content"
import { db } from "@nonete/db"
import { contentRepository } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { viewerOrNull } from "#shared/api-keys/request"
import { assertFound } from "#shared/procedures/not-found"
import { requireUserId } from "#shared/procedures/session"
import { audienceOfUser } from "#v1/content/clones/reader"
import { ensureHostedRepo, isHosted } from "#v1/content/git/hosting"
import type { contentInput } from "#v1/content/input"
import type { ContentMethodsDeps } from "#v1/content/methods/deps"
import type { contentOutput } from "#v1/content/output"
import {
  createdCredential,
  editedCredential,
} from "#v1/content/repositories/credentials"
import { assertUnlockedForKey } from "#v1/content/repositories/editing"
import { toRepository } from "#v1/content/repositories/mapping"
import {
  changesClone,
  createdUrlOf,
  editedUrlOf,
} from "#v1/content/repositories/sources"
import {
  audienceFilter,
  findRow,
  REPOSITORY_NOT_FOUND,
  sharedRepositoriesOf,
  writeEditing,
} from "#v1/content/repositories/store"

// The platform's repositories, which admins manage: create, edit, browse,
// lock, delete and sync them.

const NOT_IN_REPOSITORY_MESSAGE = "No existe esa rama o ruta en el repositorio"

export function createPlatformMethods({
  reader,
  hostedRoot,
  sources,
}: ContentMethodsDeps) {
  const {
    branchesSourceOf,
    foldersSourceOf,
    hostedFolderOf,
    removeHostedFolder,
  } = sources

  return {
    async listRepositories(): Promise<
      z.infer<typeof contentOutput.listRepositories>
    > {
      const rows = await db.query.contentRepository.findMany({
        where: audienceFilter("platform"),
        orderBy: { name: "asc" },
      })
      return rows.map(toRepository)
    },
    async createRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.createRepository>
    }): Promise<z.infer<typeof contentOutput.createRepository>> {
      const conflict = errors.CONFLICT({
        message: "Ya existe un repositorio de contenido con ese slug",
      })
      const url = createdUrlOf(input)
      const credential = await createdCredential(
        requireUserId(context),
        url,
        input.credentialId
      )
      if (await findRow(input.slug, "all")) throw conflict
      // A concurrent create with the same slug loses here, on the unique index.
      const [row] = await db
        .insert(contentRepository)
        .values({
          slug: input.slug,
          name: input.name,
          url,
          ...credential,
          ref: input.ref,
          contentPath: input.path,
        })
        .onConflictDoNothing({ target: contentRepository.slug })
        .returning()
      if (!row) throw conflict
      // Nothing has been pushed to a new hosted repository: no sync yet.
      if (isHosted(row)) {
        await ensureHostedRepo(row, hostedRoot)
      } else {
        reader.syncInBackground(row)
      }
      return toRepository(row)
    },
    async updateRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.updateRepository>
    }): Promise<z.infer<typeof contentOutput.updateRepository>> {
      const row = assertFound(
        await findRow(input.slug, "platform"),
        REPOSITORY_NOT_FOUND
      )
      const url = editedUrlOf(input)
      if (url !== undefined && url !== row.url) {
        assertUnlockedForKey(context, row)
      }
      const credential = await editedCredential(
        requireUserId(context),
        row,
        input
      )
      const patch = {
        ...(input.name !== undefined && { name: input.name }),
        ...(url !== undefined && { url }),
        ...credential,
        ...(input.ref !== undefined && { ref: input.ref }),
        ...(input.path !== undefined && { contentPath: input.path }),
      }
      if (Object.keys(patch).length === 0) return toRepository(row)
      const [updated] = await db
        .update(contentRepository)
        .set(patch)
        .where(eq(contentRepository.id, row.id))
        .returning()
      const saved = assertFound(updated, REPOSITORY_NOT_FOUND)
      if (isHosted(saved)) await ensureHostedRepo(saved, hostedRoot)
      if (changesClone(row, saved)) {
        reader.syncInBackground(saved)
      }
      return toRepository(saved)
    },
    async listBranches({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.listBranches>
    }): Promise<z.infer<typeof contentOutput.listBranches>> {
      const source = await branchesSourceOf(requireUserId(context), input)
      const result = await listRemoteBranches(source)
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return { branches: result.branches, defaultBranch: result.defaultBranch }
    },
    async listContentFolders({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.listContentFolders>
    }): Promise<z.infer<typeof contentOutput.listContentFolders>> {
      const { source, bare } = await foldersSourceOf(
        requireUserId(context),
        input
      )
      const result = await listContentFolders(source, { ref: input.ref, bare })
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return { folders: result.folders }
    },
    async readFolder({
      input,
    }: {
      input: z.infer<typeof contentInput.readFolder>
    }): Promise<z.infer<typeof contentOutput.readFolder>> {
      const folder = await hostedFolderOf(input.slug)
      const result = await readFolder(folder, input.branch, input.path)
      if (!result.ok) {
        throw errors.NOT_FOUND({ message: NOT_IN_REPOSITORY_MESSAGE })
      }
      return { entries: result.entries }
    },
    async readFile({
      input,
    }: {
      input: z.infer<typeof contentInput.readFile>
    }): Promise<z.infer<typeof contentOutput.readFile>> {
      const folder = await hostedFolderOf(input.slug)
      const result = await readFile(folder, input.branch, input.path)
      if (!result.ok) {
        throw errors.NOT_FOUND({ message: NOT_IN_REPOSITORY_MESSAGE })
      }
      if (result.kind === "text") {
        return {
          path: input.path,
          size: result.size,
          kind: result.kind,
          content: result.content,
        }
      }
      return {
        path: input.path,
        size: result.size,
        kind: result.kind,
        content: null,
      }
    },
    async deleteRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.deleteRepository>
    }): Promise<z.infer<typeof contentOutput.deleteRepository>> {
      const row = assertFound(
        await findRow(input.slug, "platform"),
        REPOSITORY_NOT_FOUND
      )
      assertUnlockedForKey(context, row)
      await db.delete(contentRepository).where(eq(contentRepository.id, row.id))
      await reader.remove(row)
      await removeHostedFolder(row)
      return { id: row.id, success: true }
    },
    async syncRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.syncRepository>
    }): Promise<z.infer<typeof contentOutput.syncRepository>> {
      const audience = await audienceOfUser(viewerOrNull(context), {
        sharedWith: sharedRepositoriesOf,
      })
      const row = assertFound(
        await findRow(input.slug, audience),
        REPOSITORY_NOT_FOUND
      )
      const result = await reader.sync(row)
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return toRepository(
        assertFound(await findRow(input.slug, audience), REPOSITORY_NOT_FOUND)
      )
    },
    async setRepositoryEditing({
      input,
    }: {
      input: z.infer<typeof contentInput.setRepositoryEditing>
    }): Promise<z.infer<typeof contentOutput.setRepositoryEditing>> {
      const row = assertFound(
        await findRow(input.slug, "platform"),
        REPOSITORY_NOT_FOUND
      )
      return toRepository(await writeEditing(row, input.enabled))
    },
    async sync(): Promise<z.infer<typeof contentOutput.sync>> {
      const repositories: z.infer<typeof contentOutput.sync>["repositories"] =
        []
      const failures: string[] = []
      for (const { repository, result } of await reader.syncAll()) {
        if (result.ok) {
          repositories.push({ slug: repository.slug, commit: result.commit })
        } else {
          failures.push(`${repository.slug} (${result.error})`)
        }
      }
      // Every repository was tried; the run still fails so /crons shows it.
      if (failures.length > 0) {
        throw errors.BAD_GATEWAY({
          message: `Content repositories failed to sync: ${failures.join("; ")}`,
        })
      }
      return { repositories }
    },
  }
}
