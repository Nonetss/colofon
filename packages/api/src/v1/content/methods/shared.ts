import { listContentFolders } from "@nonete/content"
import { db } from "@nonete/db"
import { contentRepository } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { viewerOf } from "#shared/api-keys/request"
import { assertFound } from "#shared/procedures/not-found"
import type { contentInput } from "#v1/content/input"
import type { ContentMethodsDeps } from "#v1/content/methods/deps"
import type { contentOutput, SharedRepositoryOutput } from "#v1/content/output"
import { editingFactsOf } from "#v1/content/repositories/editing"
import { toSharedRepository } from "#v1/content/repositories/mapping"
import {
  findShared,
  REPOSITORY_NOT_FOUND,
  repositoryTarget,
  sharedRepositoriesOf,
} from "#v1/content/repositories/store"
import { liveNotifier } from "#v1/live/notifier/notifier"

// The repositories other users share with the caller: list them, list their
// content folders and pick the folder the site is read from.

export function createSharedMethods({ reader, sources }: ContentMethodsDeps) {
  const { storedSourceOf, assertAllowedRemote } = sources

  return {
    async listSharedRepositories({
      context,
    }: {
      context: Context
    }): Promise<z.infer<typeof contentOutput.listSharedRepositories>> {
      const viewer = viewerOf(context)
      const { userId } = viewer
      const shared = await sharedRepositoriesOf(viewer)
      if (shared.size === 0) return []
      const rows = await db.query.contentRepository.findMany({
        where: { id: { in: [...shared.keys()] } },
        orderBy: { name: "asc" },
      })
      const facts = await editingFactsOf(userId)
      const repositories: SharedRepositoryOutput[] = []
      for (const row of rows) {
        const organization = shared.get(row.id)
        if (organization === undefined || row.ownerId === userId) continue
        repositories.push(toSharedRepository(row, organization, userId, facts))
      }
      return repositories
    },
    async listSharedContentFolders({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.listSharedContentFolders>
    }): Promise<z.infer<typeof contentOutput.listContentFolders>> {
      const { row } = assertFound(
        await findShared(input.slug, viewerOf(context)),
        REPOSITORY_NOT_FOUND
      )
      const { source, hosted } = await storedSourceOf(row)
      if (!hosted) await assertAllowedRemote(source)
      const result = await listContentFolders(source, {
        ref: input.ref ?? row.ref,
        httpsOnly: !hosted,
        bare: hosted,
      })
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return { folders: result.folders }
    },
    async updateSharedRepositoryPath({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.updateSharedRepositoryPath>
    }): Promise<z.infer<typeof contentOutput.updateSharedRepositoryPath>> {
      const viewer = viewerOf(context)
      const { userId } = viewer
      const { row, organization } = assertFound(
        await findShared(input.slug, viewer),
        REPOSITORY_NOT_FOUND
      )
      if (input.path === row.contentPath) {
        const facts = await editingFactsOf(userId)
        return toSharedRepository(row, organization, userId, facts)
      }
      // The folder is the owner's site and every member's: only one the clone
      // has can replace the current one.
      const root = await reader.contentRoot({
        ...row,
        contentPath: input.path,
      })
      if (root === undefined) {
        throw errors.BAD_REQUEST({
          message: "Esa carpeta no existe en el repositorio",
        })
      }
      const [updated] = await db
        .update(contentRepository)
        .set({ contentPath: input.path })
        .where(eq(contentRepository.id, row.id))
        .returning()
      const saved = assertFound(updated, REPOSITORY_NOT_FOUND)
      if (saved.ownerId !== null) {
        liveNotifier().publish({
          targets: [repositoryTarget(saved.id, saved.ownerId)],
          topics: ["repositories"],
        })
      }
      const facts = await editingFactsOf(userId)
      return toSharedRepository(saved, organization, userId, facts)
    },
  }
}
