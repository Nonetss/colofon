import { defineRelations } from "drizzle-orm"
import * as schema from "#schema"

export const relations = defineRelations(schema, (r) => ({
  user: {
    sessions: r.many.session(),
    accounts: r.many.account(),
    members: r.many.member(),
    teamMembers: r.many.teamMember(),
    invitationsSent: r.many.invitation(),
    apikeys: r.many.apikey(),
    comments: r.many.comments(),
    teams: r.many.team({
      from: r.user.id.through(r.teamMember.userId),
      to: r.team.id.through(r.teamMember.teamId),
    }),
  },
  session: {
    user: r.one.user({
      from: r.session.userId,
      to: r.user.id,
    }),
    activeOrganization: r.one.organization({
      from: r.session.activeOrganizationId,
      to: r.organization.id,
      optional: true,
    }),
    activeTeam: r.one.team({
      from: r.session.activeTeamId,
      to: r.team.id,
      optional: true,
    }),
  },
  account: {
    user: r.one.user({
      from: r.account.userId,
      to: r.user.id,
    }),
  },
  organization: {
    members: r.many.member(),
    teams: r.many.team(),
    invitations: r.many.invitation(),
    roles: r.many.organizationRole(),
    repositoryShares: r.many.contentRepositoryShare(),
    secretShares: r.many.secretShare(),
    mcpServerShares: r.many.mcpServerShare(),
    sshCredentialShares: r.many.sshCredentialShare(),
    sshServerGroupShares: r.many.sshServerGroupShare(),
    openApiShares: r.many.openApiShare(),
  },
  organizationRole: {
    organization: r.one.organization({
      from: r.organizationRole.organizationId,
      to: r.organization.id,
    }),
  },
  team: {
    organization: r.one.organization({
      from: r.team.organizationId,
      to: r.organization.id,
    }),
    teamMembers: r.many.teamMember(),
    invitations: r.many.invitation(),
    users: r.many.user({
      from: r.team.id.through(r.teamMember.teamId),
      to: r.user.id.through(r.teamMember.userId),
    }),
  },
  teamMember: {
    team: r.one.team({
      from: r.teamMember.teamId,
      to: r.team.id,
    }),
    user: r.one.user({
      from: r.teamMember.userId,
      to: r.user.id,
    }),
  },
  member: {
    organization: r.one.organization({
      from: r.member.organizationId,
      to: r.organization.id,
    }),
    user: r.one.user({
      from: r.member.userId,
      to: r.user.id,
    }),
  },
  invitation: {
    organization: r.one.organization({
      from: r.invitation.organizationId,
      to: r.organization.id,
    }),
    inviter: r.one.user({
      from: r.invitation.inviterId,
      to: r.user.id,
    }),
    team: r.one.team({
      from: r.invitation.teamId,
      to: r.team.id,
      optional: true,
    }),
  },
  apikey: {
    user: r.one.user({
      from: r.apikey.referenceId,
      to: r.user.id,
    }),
  },
  cronJob: {
    runs: r.many.cronRun(),
  },
  cronRun: {
    job: r.one.cronJob({
      from: r.cronRun.jobId,
      to: r.cronJob.id,
    }),
  },
  contentRepository: {
    owner: r.one.user({
      from: r.contentRepository.ownerId,
      to: r.user.id,
      optional: true,
    }),
    shares: r.many.contentRepositoryShare(),
  },
  contentRepositoryShare: {
    repository: r.one.contentRepository({
      from: r.contentRepositoryShare.repositoryId,
      to: r.contentRepository.id,
    }),
    organization: r.one.organization({
      from: r.contentRepositoryShare.organizationId,
      to: r.organization.id,
    }),
  },
  secret: {
    owner: r.one.user({
      from: r.secret.userId,
      to: r.user.id,
    }),
    shares: r.many.secretShare(),
  },
  secretShare: {
    secret: r.one.secret({
      from: r.secretShare.secretId,
      to: r.secret.id,
    }),
    organization: r.one.organization({
      from: r.secretShare.organizationId,
      to: r.organization.id,
    }),
  },
  mcpServer: {
    owner: r.one.user({
      from: r.mcpServer.userId,
      to: r.user.id,
    }),
    shares: r.many.mcpServerShare(),
  },
  mcpServerShare: {
    server: r.one.mcpServer({
      from: r.mcpServerShare.serverId,
      to: r.mcpServer.id,
    }),
    organization: r.one.organization({
      from: r.mcpServerShare.organizationId,
      to: r.organization.id,
    }),
  },
  sshCredential: {
    owner: r.one.user({
      from: r.sshCredential.userId,
      to: r.user.id,
    }),
    shares: r.many.sshCredentialShare(),
  },
  sshCredentialShare: {
    credential: r.one.sshCredential({
      from: r.sshCredentialShare.credentialId,
      to: r.sshCredential.id,
    }),
    organization: r.one.organization({
      from: r.sshCredentialShare.organizationId,
      to: r.organization.id,
    }),
  },
  sshServer: {
    owner: r.one.user({
      from: r.sshServer.userId,
      to: r.user.id,
    }),
    credential: r.one.sshCredential({
      from: r.sshServer.credentialId,
      to: r.sshCredential.id,
      optional: true,
    }),
    groupMembers: r.many.sshServerGroupMember(),
  },
  sshServerGroup: {
    owner: r.one.user({
      from: r.sshServerGroup.userId,
      to: r.user.id,
    }),
    members: r.many.sshServerGroupMember(),
    shares: r.many.sshServerGroupShare(),
  },
  sshServerGroupMember: {
    group: r.one.sshServerGroup({
      from: r.sshServerGroupMember.groupId,
      to: r.sshServerGroup.id,
    }),
    server: r.one.sshServer({
      from: r.sshServerGroupMember.serverId,
      to: r.sshServer.id,
    }),
  },
  sshServerGroupShare: {
    group: r.one.sshServerGroup({
      from: r.sshServerGroupShare.groupId,
      to: r.sshServerGroup.id,
    }),
    organization: r.one.organization({
      from: r.sshServerGroupShare.organizationId,
      to: r.organization.id,
    }),
  },
  openApi: {
    owner: r.one.user({
      from: r.openApi.userId,
      to: r.user.id,
    }),
    credential: r.one.openApiCredential({
      from: r.openApi.id,
      to: r.openApiCredential.apiId,
      optional: true,
    }),
    // Not `document`: that is the column with the parsed one.
    writtenDocument: r.one.openApiDocument({
      from: r.openApi.id,
      to: r.openApiDocument.apiId,
      optional: true,
    }),
    shares: r.many.openApiShare(),
  },
  openApiDocument: {
    api: r.one.openApi({
      from: r.openApiDocument.apiId,
      to: r.openApi.id,
    }),
  },
  openApiCredential: {
    api: r.one.openApi({
      from: r.openApiCredential.apiId,
      to: r.openApi.id,
    }),
  },
  openApiShare: {
    api: r.one.openApi({
      from: r.openApiShare.apiId,
      to: r.openApi.id,
    }),
    organization: r.one.organization({
      from: r.openApiShare.organizationId,
      to: r.organization.id,
    }),
  },
  comments: {
    author: r.one.user({
      from: r.comments.authorId,
      to: r.user.id,
    }),
  },
}))
