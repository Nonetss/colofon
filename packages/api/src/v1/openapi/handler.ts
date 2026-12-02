import { db } from "@nonete/db"
import { openApiShare } from "@nonete/db/schema"
import { eq } from "drizzle-orm"
import type { z } from "zod"
import type { Context } from "#context"
import { errors } from "#errors"
import { secretsEnabled } from "#lib/crypto/cipher"
import { ownRowsOf, viewerOf } from "#shared/api-keys/request"
import {
  organizationsOf,
  ownersOrganizations,
} from "#shared/organizations/shares"
import { assertFound } from "#shared/procedures/not-found"
import { requireUserId } from "#shared/procedures/session"
import { liveNotifier } from "#v1/live/notifier/notifier"
import { countsAsReading, operationsOf } from "#v1/openapi/document/operations"
import {
  DEFAULT_DOWNLOAD_OPTIONS,
  type DownloadOptions,
} from "#v1/openapi/document/read"
import type { openApiInput } from "#v1/openapi/input"
import {
  assertOpenApiEnabled,
  assertSharedApiNameFree,
  credentialsOfApis,
  sharedApisOf,
  usableApiById,
} from "#v1/openapi/store/access"
import {
  apiTarget,
  createApi,
  deleteApi,
  documentOfApi,
  findOwned,
  publishApiChange,
  refreshApi,
  toApi,
  toSharedApi,
  type UpdateInput,
  updateApi,
} from "#v1/openapi/store/apis"

// The `v1.openApi` procedures: the caller's lists, and their writes through
// `store/apis.ts`, which the MCP's `api_save` and `api_delete` share.

const NOT_FOUND = "API no encontrada"

export const openApiHandler = {
  async list({ context }: { context: Context }) {
    const viewer = viewerOf(context)
    if (!secretsEnabled()) return { enabled: false, apis: [], shared: [] }
    const [rows, shared] = await Promise.all([
      db.query.openApi.findMany({
        where: { userId: viewer.userId },
        with: { credential: true, shares: { with: { organization: true } } },
        orderBy: { name: "asc" },
      }),
      sharedApisOf(viewer),
    ])
    const byApi = await credentialsOfApis(shared.map((each) => each.api.id))
    return {
      enabled: true,
      apis: ownRowsOf(viewer, rows).map((row) =>
        toApi(row, row.credential, organizationsOf(row.shares))
      ),
      shared: shared.map((each) => toSharedApi(each, byApi)),
    }
  },

  async create({
    context,
    input,
    options = DEFAULT_DOWNLOAD_OPTIONS,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.create>
    options?: DownloadOptions
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    return await createApi(userId, input, options)
  },

  async update({
    context,
    input,
    options = DEFAULT_DOWNLOAD_OPTIONS,
  }: {
    context: Context
    input: UpdateInput
    options?: DownloadOptions
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    return await updateApi(userId, input, options)
  },

  async refresh({
    context,
    input,
    options = DEFAULT_DOWNLOAD_OPTIONS,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.refresh>
    options?: DownloadOptions
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    return await refreshApi(userId, input, options)
  },

  async delete({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.delete>
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    return await deleteApi(userId, input)
  },

  async operations({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.operations>
  }) {
    assertOpenApiEnabled()
    const api = assertFound(
      await usableApiById(viewerOf(context), input.id),
      NOT_FOUND
    )
    return {
      operations: operationsOf(api.document).map((operation) => ({
        id: operation.id,
        method: operation.method,
        path: operation.path,
        summary: operation.summary,
        tags: operation.tags,
        deprecated: operation.deprecated,
        reading: countsAsReading(operation, api.readTags),
      })),
    }
  },

  async document({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.document>
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    return await documentOfApi(userId, input.id)
  },

  async share({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof openApiInput.share>
  }) {
    assertOpenApiEnabled()
    const userId = requireUserId(context)
    const current = await findOwned(userId, input.id)
    const wanted = [...new Set(input.organizationIds)]
    const memberships = await ownersOrganizations(userId, wanted)
    if (memberships.length !== wanted.length)
      throw errors.NOT_FOUND({ message: "Organización no encontrada" })
    await assertSharedApiNameFree(current.name, wanted, current.id)
    // Members of an organization left out lose it: read them first.
    const before = await liveNotifier().audience([
      apiTarget(userId, current.id),
    ])
    await db.transaction(async (tx) => {
      await tx.delete(openApiShare).where(eq(openApiShare.apiId, current.id))
      if (wanted.length === 0) return
      await tx.insert(openApiShare).values(
        wanted.map((organizationId) => ({
          apiId: current.id,
          organizationId,
        }))
      )
    })
    publishApiChange(userId, current.id, before)
    return toApi(current, current.credential, organizationsOf(memberships))
  },
}
