import { closeCronEvents } from "#v1/cron/events"
import { closeLiveEvents } from "#v1/live/events"
import { closeMcp } from "#v1/mcp/endpoints/http"

/**
 * Ends every v1 stream that outlives its request: the open cron run and job
 * watchers, the users' live change streams, and the MCP exchanges still answering. A feature that adds such a
 * stream registers its closer here.
 */
export async function closeStreams(): Promise<void> {
  closeCronEvents()
  closeLiveEvents()
  await closeMcp()
}
