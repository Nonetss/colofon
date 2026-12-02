import { listContentFolders, listRemoteBranches } from "@nonete/content"
import { db } from "@nonete/db"
import { contentRepository, contentRepositoryShare } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { ownedRowReaches, viewerOf } from "#shared/api-keys/request"
import {
  organizationsOf,
  ownersOrganizations,
} from "#shared/organizations/shares"
import { assertFound } from "#shared/procedures/not-found"
import { requireUserId } from "#shared/procedures/session"
import { ensureHostedRepo, isHosted } from "#v1/content/git/hosting"
import type { contentInput } from "#v1/content/input"
import type { ContentMethodsDeps } from "#v1/content/methods/deps"
import type { contentOutput } from "#v1/content/output"
import {
  createdCredential,
  credentialPatch,
} from "#v1/content/repositories/credentials"
import { assertUnlockedForKey } from "#v1/content/repositories/editing"
import {
  ownSharesOf,
  toOwnRepository,
  withPermissions,
} from "#v1/content/repositories/mapping"
import { changesClone, createdUrlOf } from "#v1/content/repositories/sources"
import {
  findOwned,
  findRow,
  REPOSITORY_NOT_FOUND,
  repositoryTarget,
  writeEditing,
} from "#v1/content/repositories/store"
import { liveNotifier } from "#v1/live/notifier/notifier"

// A user's own repositories: create, edit, share, lock and delete them, and
// list the branches and content folders of their sources.

const READ_ONLY_NOT_SHARED_MESSAGE =
  "Solo puede ser de lectura una organización con la que se comparte"

export function createOwnMethods({
  reader,
  hostedRoot,
  sources,
}: ContentMethodsDeps) {
  const { ownSourceOf, assertAllowedRemote, removeHostedFolder } = sources

  return {
    async listMyRepositories({
      context,
    }: {
      context: Context
    }): Promise<z.infer<typeof contentOutput.listMyRepositories>> {
      const viewer = viewerOf(context)
      const rows = await db.query.contentRepository.findMany({
        where: { ownerId: viewer.userId },
        with: { shares: { with: { organization: true } } },
        orderBy: { name: "asc" },
      })
      return rows
        .filter((row) => ownedRowReaches(viewer, row.shares))
        .map((row) => toOwnRepository(row, ownSharesOf(row.shares)))
    },
    async createMyRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.createMyRepository>
    }): Promise<z.infer<typeof contentOutput.createMyRepository>> {
      const ownerId = requireUserId(context)
      const conflict = errors.CONFLICT({
        message: "Ya existe un repositorio con ese slug",
      })
      const url = createdUrlOf(input)
      const credential = await createdCredential(
        ownerId,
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
          ownerId,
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
      liveNotifier().publish({
        targets: [repositoryTarget(row.id, ownerId)],
        topics: ["repositories"],
      })
      return toOwnRepository(row, [])
    },
    async updateMyRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.updateMyRepository>
    }): Promise<z.infer<typeof contentOutput.updateMyRepository>> {
      const ownerId = requireUserId(context)
      const row = assertFound(
        await findOwned(input.slug, ownerId),
        REPOSITORY_NOT_FOUND
      )
      // A repository keeps the source it was created with.
      if (
        isHosted(row) &&
        (input.url !== undefined || input.credentialId !== undefined)
      ) {
        throw errors.BAD_REQUEST({
          message: "Un repositorio alojado no tiene URL ni credencial",
        })
      }
      if (input.url !== undefined && input.url !== row.url) {
        assertUnlockedForKey(context, row)
      }
      const credential = await credentialPatch(ownerId, row, input)
      const patch = {
        ...(input.name !== undefined && { name: input.name }),
        ...(input.url !== undefined && { url: input.url }),
        ...credential,
        ...(input.ref !== undefined && { ref: input.ref }),
        ...(input.path !== undefined && { contentPath: input.path }),
      }
      const organizations = ownSharesOf(row.shares)
      if (Object.keys(patch).length === 0)
        return toOwnRepository(row, organizations)
      const [updated] = await db
        .update(contentRepository)
        .set(patch)
        .where(eq(contentRepository.id, row.id))
        .returning()
      const saved = assertFound(updated, REPOSITORY_NOT_FOUND)
      if (changesClone(row, saved)) reader.syncInBackground(saved)
      liveNotifier().publish({
        targets: [repositoryTarget(row.id, ownerId)],
        topics: ["repositories"],
      })
      return toOwnRepository(saved, organizations)
    },
    async shareMyRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.shareMyRepository>
    }): Promise<z.infer<typeof contentOutput.shareMyRepository>> {
      const ownerId = requireUserId(context)
      const row = assertFound(
        await findOwned(input.slug, ownerId),
        REPOSITORY_NOT_FOUND
      )
      const wanted = new Set(input.organizationIds)
      const readOnly = new Set(input.readOnlyOrganizationIds)
      if (!input.readOnlyOrganizationIds.every((id) => wanted.has(id))) {
        throw errors.BAD_REQUEST({ message: READ_ONLY_NOT_SHARED_MESSAGE })
      }
      const organizations = await ownersOrganizations(ownerId, [...wanted])
      if (organizations.length !== wanted.size)
        throw errors.NOT_FOUND({ message: "Organización no encontrada" })
      // Members of an organization left out lose it: tell them too.
      const target = repositoryTarget(row.id, ownerId)
      const before = await liveNotifier().audience([target])
      await db.transaction(async (tx) => {
        await tx
          .delete(contentRepositoryShare)
          .where(eq(contentRepositoryShare.repositoryId, row.id))
        if (wanted.size === 0) return
        await tx.insert(contentRepositoryShare).values(
          [...wanted].map((organizationId) => ({
            repositoryId: row.id,
            organizationId,
            canEdit: !readOnly.has(organizationId),
          }))
        )
      })
      liveNotifier().publish({
        users: before,
        targets: [target],
        topics: ["repositories"],
      })
      return toOwnRepository(
        row,
        withPermissions(organizationsOf(organizations), readOnly)
      )
    },
    async setMyRepositoryEditing({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.setMyRepositoryEditing>
    }): Promise<z.infer<typeof contentOutput.setMyRepositoryEditing>> {
      const ownerId = requireUserId(context)
      const row = assertFound(
        await findOwned(input.slug, ownerId),
        REPOSITORY_NOT_FOUND
      )
      const saved = await writeEditing(row, input.enabled)
      liveNotifier().publish({
        targets: [repositoryTarget(row.id, ownerId)],
        topics: ["repositories"],
      })
      return toOwnRepository(saved, ownSharesOf(row.shares))
    },
    async deleteMyRepository({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.deleteMyRepository>
    }): Promise<z.infer<typeof contentOutput.deleteMyRepository>> {
      const ownerId = requireUserId(context)
      const row = assertFound(
        await findOwned(input.slug, ownerId),
        REPOSITORY_NOT_FOUND
      )
      assertUnlockedForKey(context, row)
      const target = repositoryTarget(row.id, ownerId)
      const before = await liveNotifier().audience([target])
      await db.delete(contentRepository).where(eq(contentRepository.id, row.id))
      liveNotifier().publish({
        users: before,
        targets: [target],
        topics: ["repositories"],
      })
      await reader.remove(row)
      await removeHostedFolder(row)
      return { id: row.id, success: true }
    },
    async listMyBranches({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.listMyBranches>
    }): Promise<z.infer<typeof contentOutput.listBranches>> {
      const { source, hosted } = await ownSourceOf(
        requireUserId(context),
        input
      )
      if (!hosted) await assertAllowedRemote(source)
      const result = await listRemoteBranches(source, undefined, !hosted)
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return { branches: result.branches, defaultBranch: result.defaultBranch }
    },
    async listMyContentFolders({
      context,
      input,
    }: {
      context: Context
      input: z.infer<typeof contentInput.listMyContentFolders>
    }): Promise<z.infer<typeof contentOutput.listContentFolders>> {
      const { source, hosted } = await ownSourceOf(
        requireUserId(context),
        input
      )
      if (!hosted) await assertAllowedRemote(source)
      const result = await listContentFolders(source, {
        ref: input.ref,
        httpsOnly: !hosted,
        bare: hosted,
      })
      if (!result.ok) throw errors.BAD_GATEWAY({ message: result.error })
      return { folders: result.folders }
    },
  }
}
