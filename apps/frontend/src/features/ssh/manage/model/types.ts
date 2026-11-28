import type { AppRouterClient } from "@nonete/api/router"

type CredentialClient = AppRouterClient["v1"]["sshCredential"]
type ServerClient = AppRouterClient["v1"]["sshServer"]
type GroupClient = AppRouterClient["v1"]["sshGroup"]

export type SshCredentialList = Awaited<ReturnType<CredentialClient["list"]>>
export type SshCredentialItem = SshCredentialList["credentials"][number]
export type SharedSshCredentialItem = SshCredentialList["shared"][number]
export type SshCredentialCreateInput = Parameters<CredentialClient["create"]>[0]
export type SshCredentialUpdateInput = Parameters<CredentialClient["update"]>[0]
export type SshCredentialShareInput = Parameters<CredentialClient["share"]>[0]

export type SshServerList = Awaited<ReturnType<ServerClient["list"]>>
export type SshServerItem = SshServerList["servers"][number]
export type SharedSshServerItem = SshServerList["shared"][number]
export type SshServerStatus = SshServerItem["status"]
export type SshServerCreateInput = Parameters<ServerClient["create"]>[0]
export type SshServerUpdateInput = Parameters<ServerClient["update"]>[0]
export type SshHostKey = Awaited<ReturnType<ServerClient["scanHostKey"]>>
export type SshUsageEntry = Awaited<
  ReturnType<ServerClient["usage"]>
>["entries"][number]

export type SshGroupList = Awaited<ReturnType<GroupClient["list"]>>
export type SshGroupItem = SshGroupList["groups"][number]
export type SshGroupCreateInput = Parameters<GroupClient["create"]>[0]
export type SshGroupUpdateInput = Parameters<GroupClient["update"]>[0]
export type SshGroupShareInput = Parameters<GroupClient["share"]>[0]
