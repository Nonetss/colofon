import {
  CronNotFoundError,
  CronReadOnlyError,
  CronValidationError,
  type ListedCronRun,
} from "@nonete/cron"
import type { cronJob, cronRun } from "@nonete/db/schema/cron"
import type { z } from "zod"

import type { Context } from "#context"
import { errors } from "#errors"
import { paginate, sortedCursor } from "#shared/lists/pagination"
import { cursorFor } from "#shared/lists/sorted-keyset"
import { toIso, toIsoOrNull } from "#shared/procedures/dates"
import {
  cronEventsSignal,
  subscribeCronListChanges,
  subscribeCronRunChanges,
} from "#v1/cron/events"
import type { cronInput } from "#v1/cron/input"
import type { cronOutput } from "#v1/cron/output"
import { getCronService } from "#v1/cron/runtime"
import { cronTagsForKey, listCronHandlers } from "#v1/cron/scheduler/discovery"

function toJob(row: typeof cronJob.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    cronExpression: row.cronExpression,
    timezone: row.timezone,
    enabled: row.enabled,
    handlerKey: row.handlerKey,
    source: row.source,
    tags: cronTagsForKey(row.handlerKey),
    userId: row.userId,
    payload: row.payload ?? null,
    lastRunAt: toIsoOrNull(row.lastRunAt),
    nextRunAt: toIsoOrNull(row.nextRunAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  }
}

function toRun(row: typeof cronRun.$inferSelect) {
  return {
    id: row.id,
    jobId: row.jobId,
    status: row.status,
    handlerKey: row.handlerKey,
    startedAt: toIso(row.startedAt),
    finishedAt: toIsoOrNull(row.finishedAt),
    errorMessage: row.errorMessage,
    result: row.result ?? null,
  }
}

function nextRunsCursor(
  input: z.infer<typeof cronInput.listRuns>,
  hasMore: boolean,
  lastRow: ListedCronRun | undefined
): string | null {
  if (!hasMore || !lastRow) return null
  return sortedCursor.encode({
    k: input.sort,
    o: input.order,
    p: lastRow.sortValue,
    t: [lastRow.cursorStartedAt, lastRow.id],
  })
}

async function withCronErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (error) {
    if (error instanceof CronNotFoundError) {
      throw errors.NOT_FOUND({ message: error.message })
    }
    if (error instanceof CronReadOnlyError) {
      throw errors.CONFLICT({
        message: "Este cron está declarado en código y no se puede modificar",
      })
    }
    if (error instanceof CronValidationError) {
      throw errors.BAD_REQUEST({ message: error.message })
    }
    throw error
  }
}

export const cronHandler = {
  async list() {
    const rows = await getCronService().list()
    return rows.map(toJob)
  },

  async get({ input }: { input: z.infer<typeof cronInput.get> }) {
    return withCronErrors(async () => {
      const row = await getCronService().get(input.id)
      return toJob(row)
    })
  },

  async create({
    context,
    input,
  }: {
    context: Context
    input: z.infer<typeof cronInput.create>
  }) {
    return withCronErrors(async () => {
      const row = await getCronService().create({
        name: input.name,
        description: input.description,
        cronExpression: input.cronExpression,
        handlerKey: input.handlerKey,
        enabled: input.enabled,
        // Omitting userId binds the job to its creator; an explicit null opts
        // out and runs it with no user at all.
        userId: input.userId === undefined ? context.user?.id : input.userId,
        payload: input.payload,
        timezone: "UTC",
      })
      return toJob(row)
    })
  },

  async setEnabled({ input }: { input: z.infer<typeof cronInput.setEnabled> }) {
    return withCronErrors(async () => {
      const row = await getCronService().setEnabled(input.id, input.enabled)
      return toJob(row)
    })
  },

  async update({ input }: { input: z.infer<typeof cronInput.update> }) {
    return withCronErrors(async () => {
      const { id, ...patch } = input
      const row = await getCronService().update(id, patch)
      return toJob(row)
    })
  },

  async remove({ input }: { input: z.infer<typeof cronInput.remove> }) {
    return withCronErrors(async () => {
      await getCronService().remove(input.id)
      return { id: input.id }
    })
  },

  async runNow({ input }: { input: z.infer<typeof cronInput.runNow> }) {
    return withCronErrors(async () => {
      const row = await getCronService().runNow(input.id)
      return toRun(row)
    })
  },

  async listRuns({ input }: { input: z.infer<typeof cronInput.listRuns> }) {
    // Tiebreak: start time, then id (both newest first).
    const cursor = cursorFor(input.cursor, input.sort, input.order, 2)
    const rows = await getCronService().listRuns({
      jobId: input.jobId,
      statuses: input.statuses,
      sort: input.sort,
      order: input.order,
      limit: input.limit + 1,
      cursor,
    })
    const { page, hasMore, lastRow } = paginate(rows, input.limit)
    return {
      runs: page.map(toRun),
      nextCursor: nextRunsCursor(input, hasMore, lastRow),
    }
  },

  async handlers() {
    return listCronHandlers()
  },

  /**
   * Streams the job's run changes until the caller leaves or the backend
   * shuts down. Subscribes before sending `subscribed`, so nothing published
   * after that event is missed; the client refetches on it to cover what
   * happened before.
   */
  async *watchRuns({
    input,
    signal,
  }: {
    input: z.infer<typeof cronInput.watchRuns>
    signal?: AbortSignal
  }): AsyncGenerator<z.infer<typeof cronOutput.runEvent>> {
    await withCronErrors(() => getCronService().get(input.jobId))

    const stop = cronEventsSignal(signal)
    if (stop.aborted) return
    const changes = subscribeCronRunChanges(stop)

    yield { type: "subscribed" }

    try {
      for await (const change of changes) {
        if (change.jobId !== input.jobId) continue
        yield { type: "run", runId: change.runId, status: change.status }
      }
    } catch (error) {
      // The subscription throws the abort reason: a client that left or a
      // shutdown ends the stream normally, not as a failure.
      if (stop.aborted) return
      throw error
    }
  },

  /**
   * Streams a `changed` event for every change that may alter the job list
   * until the caller leaves or the backend shuts down. Like `watchRuns`, it
   * subscribes before sending `subscribed`, and the client refetches on it.
   */
  async *watchJobs({
    signal,
  }: {
    signal?: AbortSignal
  }): AsyncGenerator<z.infer<typeof cronOutput.jobsEvent>> {
    const stop = cronEventsSignal(signal)
    if (stop.aborted) return
    const changes = subscribeCronListChanges(stop)

    yield { type: "subscribed" }

    try {
      for await (const _ of changes) {
        yield { type: "changed" }
      }
    } catch (error) {
      if (stop.aborted) return
      throw error
    }
  },
}
