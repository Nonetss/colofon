// What the backend mounts and starts, so it imports this package only through
// its root modules (`context`, `router`, `lifecycle` and this one) and never
// reaches into a feature: the guard of Better Auth's routes, the hosted repositories' git endpoint, the editor
// schema path, the documentation MCP with its request and SSH executors and its uploads, the first
// content sync, and the cron procedures and events the scheduler runs.

export { handleAuthRequest } from "#lib/api-key-gate"
export { SCHEMAS_PATH } from "#v1/content/handler"
export { gitHttp, startContentSync } from "#v1/content/runtime"
export { isCronHandlerKey } from "#v1/cron/discovery"
export { publishCronJobsChange, publishCronRunChange } from "#v1/cron/events"
export { bindCronService } from "#v1/cron/runtime"
export {
  reportCronConsistency,
  runCronProcedure,
  syncCodeDeclaredJobs,
} from "#v1/cron/startup"
export { serveMcp } from "#v1/mcp/http"
export { serveUpload } from "#v1/mcp/upload"
export {
  createHostedExecutor,
  type HostedExecutor,
} from "#v1/mcp-server/executor"
export { runner as mcpRunner } from "#v1/mcp-server/runner"
export { createOpenApiExecutor } from "#v1/openapi/executor"
export { executeRequest } from "#v1/secret/request/execute"
export { createSshExecutor } from "#v1/ssh-server/executor"
