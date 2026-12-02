// What the backend mounts and starts, so it imports this package only through
// its root modules (`context`, `router`, `lifecycle` and this one) and never
// reaches into a feature: the guard of Better Auth's routes, what the request's API key reaches, the hosted repositories' git endpoint, the editor
// schema path, the documentation MCP with its request and SSH executors, its uploads and its notices endpoint, the first
// content sync, and the cron procedures and events the scheduler runs.

export { handleAuthRequest } from "#lib/auth/api-key-gate"
export {
  allows,
  apiKeyIdOf,
  scopeOf,
  viewerOf,
} from "#shared/api-keys/request"
export { SCHEMAS_PATH } from "#v1/content/repositories/mapping"
export { gitHttp, startContentSync } from "#v1/content/runtime"
export { publishCronJobsChange, publishCronRunChange } from "#v1/cron/events"
export { bindCronService } from "#v1/cron/runtime"
export { isCronHandlerKey } from "#v1/cron/scheduler/discovery"
export {
  reportCronConsistency,
  runCronProcedure,
  syncCodeDeclaredJobs,
} from "#v1/cron/scheduler/startup"
export { serveMcp } from "#v1/mcp/endpoints/http"
export { serveNotices } from "#v1/mcp/endpoints/notices"
export { serveUpload } from "#v1/mcp/endpoints/upload"
export { createSshExecutor } from "#v1/mcp/tools/ssh"
export {
  createHostedExecutor,
  type HostedExecutor,
} from "#v1/mcp-server/mcp/executor"
export { runner as mcpRunner } from "#v1/mcp-server/runner/client"
export { createOpenApiExecutor } from "#v1/openapi/mcp/executor"
export { executeRequest } from "#v1/secret/request/execute"
