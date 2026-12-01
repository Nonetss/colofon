/** Complete rows with fixed defaults, for queueing on the fake database. */
import type {
  comments,
  contentRepository,
  entityIcons,
  gitCredential,
  invitation,
  mcpServer,
  member,
  notice,
  noticeRecipient,
  openApi,
  openApiCredential,
  organization,
  secret,
  secretUsage,
  session,
  sshCredential,
  sshServer,
  sshServerGroup,
  sshUsage,
  team,
  user,
} from "#schema"
import type { cronJob, cronRun } from "#schema/cron"

export type CronJobRow = typeof cronJob.$inferSelect
export type CronRunRow = typeof cronRun.$inferSelect
export type UserRow = typeof user.$inferSelect
export type SessionRow = typeof session.$inferSelect
export type CommentRow = typeof comments.$inferSelect
export type ContentRepositoryRow = typeof contentRepository.$inferSelect
export type EntityIconRow = typeof entityIcons.$inferSelect
export type OrganizationRow = typeof organization.$inferSelect
export type MemberRow = typeof member.$inferSelect
export type InvitationRow = typeof invitation.$inferSelect
export type TeamRow = typeof team.$inferSelect
export type GitCredentialRow = typeof gitCredential.$inferSelect
export type SecretRow = typeof secret.$inferSelect
export type SecretUsageRow = typeof secretUsage.$inferSelect
export type McpServerRow = typeof mcpServer.$inferSelect
export type OpenApiCredentialRow = typeof openApiCredential.$inferSelect
export type OpenApiRow = typeof openApi.$inferSelect
export type SshCredentialRow = typeof sshCredential.$inferSelect
export type SshServerRow = typeof sshServer.$inferSelect
export type SshServerGroupRow = typeof sshServerGroup.$inferSelect
export type SshUsageRow = typeof sshUsage.$inferSelect
export type NoticeRow = typeof notice.$inferSelect
export type NoticeRecipientRow = typeof noticeRecipient.$inferSelect

export const NOW = new Date("2026-01-01T00:00:00.000Z")

export function cronJobRow(overrides: Partial<CronJobRow> = {}): CronJobRow {
  return {
    id: "job-1",
    name: "Nightly cleanup",
    description: null,
    cronExpression: "0 3 * * *",
    timezone: "UTC",
    enabled: true,
    handlerKey: "v1.maintenance.cleanup",
    source: "manual",
    userId: null,
    payload: null,
    lastRunAt: null,
    nextRunAt: null,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function cronRunRow(overrides: Partial<CronRunRow> = {}): CronRunRow {
  return {
    id: "run-1",
    jobId: "job-1",
    status: "running",
    handlerKey: "v1.maintenance.cleanup",
    startedAt: NOW,
    finishedAt: null,
    errorMessage: null,
    result: null,
    ...overrides,
  }
}

export function userRow(overrides: Partial<UserRow> = {}): UserRow {
  return {
    id: "user-1",
    name: "Ada Lovelace",
    email: "ada@example.com",
    emailVerified: true,
    image: null,
    createdAt: NOW,
    updatedAt: NOW,
    role: "user",
    banned: false,
    banReason: null,
    banExpires: null,
    ...overrides,
  }
}

export function sessionRow(overrides: Partial<SessionRow> = {}): SessionRow {
  return {
    id: "session-1",
    expiresAt: NOW,
    token: "token-1",
    createdAt: NOW,
    updatedAt: NOW,
    ipAddress: null,
    userAgent: null,
    userId: "user-1",
    impersonatedBy: null,
    activeOrganizationId: null,
    activeTeamId: null,
    ...overrides,
  }
}

export function commentRow(overrides: Partial<CommentRow> = {}): CommentRow {
  return {
    id: "comment-1",
    content: "First!",
    entityType: "organization",
    entityId: "00000000-0000-4000-8000-000000000001",
    parentId: null,
    authorId: "user-1",
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function entityIconRow(
  overrides: Partial<EntityIconRow> = {}
): EntityIconRow {
  return {
    id: "icon-1",
    entityType: "organization",
    entityId: "org-1",
    icon: "book-open",
    color: "orange",
    createdBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function organizationRow(
  overrides: Partial<OrganizationRow> = {}
): OrganizationRow {
  return {
    id: "org-1",
    name: "Acme",
    slug: "acme",
    logo: null,
    createdAt: NOW,
    metadata: null,
    ...overrides,
  }
}

export function memberRow(overrides: Partial<MemberRow> = {}): MemberRow {
  return {
    id: "member-1",
    organizationId: "org-1",
    userId: "user-1",
    role: "member",
    createdAt: NOW,
    ...overrides,
  }
}

export function invitationRow(
  overrides: Partial<InvitationRow> = {}
): InvitationRow {
  return {
    id: "invitation-1",
    organizationId: "org-1",
    email: "pablo@example.com",
    role: "member",
    teamId: null,
    status: "pending",
    expiresAt: new Date("2026-01-03T00:00:00.000Z"),
    createdAt: NOW,
    inviterId: "user-1",
    ...overrides,
  }
}

export function teamRow(overrides: Partial<TeamRow> = {}): TeamRow {
  return {
    id: "team-1",
    name: "Platform",
    memberCount: 0,
    organizationId: "org-1",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function contentRepositoryRow(
  overrides: Partial<ContentRepositoryRow> = {}
): ContentRepositoryRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    slug: "documentacion",
    name: "Documentación",
    url: "https://git.example/documentacion.git",
    ownerId: null,
    credentialId: null,
    contentPath: "",
    ref: "main",
    mcpEditing: true,
    lastSyncedAt: null,
    lastCommit: null,
    lastSyncError: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function gitCredentialRow(
  overrides: Partial<GitCredentialRow> = {}
): GitCredentialRow {
  return {
    id: "00000000-0000-4000-8000-0000000000c1",
    userId: "user-id",
    host: "git.example.com",
    username: "ana",
    ciphertext: "",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function secretRow(overrides: Partial<SecretRow> = {}): SecretRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    userId: "user-id",
    name: "vortex",
    description: null,
    fieldNames: ["key", "secret"],
    ciphertext: "",
    origins: ["https://vortex.acme.lan"],
    allowWrite: false,
    allowInUrl: false,
    allowInBody: false,
    lastUsedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function secretUsageRow(
  overrides: Partial<SecretUsageRow> = {}
): SecretUsageRow {
  return {
    id: "00000000-0000-4000-8000-0000000000a1",
    userId: "user-id",
    apiKeyId: null,
    secretIds: ["00000000-0000-4000-8000-000000000001"],
    secretNames: ["vortex"],
    method: "GET",
    url: "https://vortex.acme.lan/read",
    outcome: "sent",
    status: 200,
    detail: null,
    durationMs: 12,
    createdAt: NOW,
    ...overrides,
  }
}

export function mcpServerRow(
  overrides: Partial<McpServerRow> = {}
): McpServerRow {
  return {
    id: "00000000-0000-4000-8000-0000000000b1",
    userId: "user-id",
    name: "tickets",
    command: "uvx",
    args: ["--from", "tickets-mcp==1.0.0", "tickets-mcp"],
    env: { TICKETS_URL: "https://tickets.example", TICKETS_TOKEN: "abc" },
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function sshCredentialRow(
  overrides: Partial<SshCredentialRow> = {}
): SshCredentialRow {
  return {
    id: "00000000-0000-4000-8000-0000000000c1",
    userId: "user-id",
    name: "deploy",
    description: null,
    username: "deploy",
    kind: "password",
    publicKeyFingerprint: null,
    hasPassphrase: false,
    ciphertext: "",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function sshServerRow(
  overrides: Partial<SshServerRow> = {}
): SshServerRow {
  return {
    id: "00000000-0000-4000-8000-0000000000d1",
    userId: "user-id",
    name: "web-1",
    description: null,
    host: "10.0.0.12",
    port: 22,
    hostKeyFingerprint: "SHA256:I520qRN87MRSrUtwVFKCqMuJFs9m1UzuW8O2DcReEE8",
    hostKeyAlgorithm: "ssh-ed25519",
    credentialId: "00000000-0000-4000-8000-0000000000c1",
    lastUsedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function sshServerGroupRow(
  overrides: Partial<SshServerGroupRow> = {}
): SshServerGroupRow {
  return {
    id: "00000000-0000-4000-8000-0000000000e1",
    userId: "user-id",
    name: "produccion",
    description: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function sshUsageRow(overrides: Partial<SshUsageRow> = {}): SshUsageRow {
  return {
    id: "00000000-0000-4000-8000-0000000000f1",
    userId: "user-id",
    apiKeyId: null,
    serverId: "00000000-0000-4000-8000-0000000000d1",
    serverOwnerId: "user-id",
    serverName: "web-1",
    command: "uptime",
    outcome: "ran",
    exitCode: 0,
    signal: null,
    detail: null,
    durationMs: 40,
    createdAt: NOW,
    ...overrides,
  }
}

export function openApiCredentialRow(
  overrides: Partial<OpenApiCredentialRow> = {}
): OpenApiCredentialRow {
  return {
    id: "00000000-0000-4000-8000-0000000000a1",
    apiId: "00000000-0000-4000-8000-0000000000b1",
    userId: "user-id",
    kind: "bearer",
    headerName: null,
    paramName: null,
    username: null,
    parts: null,
    tokenUrl: null,
    scope: null,
    clientAuth: null,
    ciphertext: "",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function openApiRow(overrides: Partial<OpenApiRow> = {}): OpenApiRow {
  return {
    id: "00000000-0000-4000-8000-0000000000b1",
    userId: "user-id",
    name: "tiempo",
    description: null,
    specUrl: "https://api.tiempo.example/openapi.json",
    baseUrl: null,
    allowWrite: false,
    allowSelfSigned: false,
    readTags: [],
    document: {
      openapi: "3.1.0",
      info: { title: "Tiempo", version: "1" },
      paths: {},
    },
    title: "Tiempo",
    version: "1",
    serverUrl: "https://api.tiempo.example/v2",
    operationCount: 0,
    fetchedAt: NOW,
    fetchError: null,
    fetchErrorAt: null,
    lastUsedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

export function noticeRow(overrides: Partial<NoticeRow> = {}): NoticeRow {
  return {
    id: "00000000-0000-4000-8000-0000000000c1",
    senderId: "user-id",
    organizationId: "org-1",
    message: "Voy a cambiar el DNS",
    wholeOrganization: true,
    kind: "notice",
    refersToId: null,
    withdrawnAt: null,
    resourceKind: null,
    resourceId: null,
    resourceName: null,
    level: "info",
    startsAt: null,
    endsAt: null,
    expiresAt: new Date(NOW.getTime() + 24 * 60 * 60 * 1000),
    createdAt: NOW,
    ...overrides,
  }
}

export function noticeRecipientRow(
  overrides: Partial<NoticeRecipientRow> = {}
): NoticeRecipientRow {
  return {
    noticeId: "00000000-0000-4000-8000-0000000000c1",
    userId: "other-user-id",
    takenAt: null,
    ...overrides,
  }
}
