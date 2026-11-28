import type {
  SharedSshCredentialItem,
  SharedSshServerItem,
  SshCredentialItem,
  SshGroupItem,
  SshServerItem,
} from "@/features/ssh/manage"
import type { SearchTexts } from "@/lib/text-search"

// What each SSH list is searched by: what its table shows, plus the
// description.

function namesOf(items: { name: string }[]): string[] {
  return items.map((item) => item.name)
}

function credentialTexts(server: SshServerItem): string[] {
  if (server.credential === null) return []
  return [server.credential.reference, server.credential.username]
}

export function serverTexts(server: SshServerItem): SearchTexts {
  return [
    server.name,
    server.description,
    server.host,
    ...credentialTexts(server),
    ...namesOf(server.groups),
  ]
}

export function sharedServerTexts(server: SharedSshServerItem): SearchTexts {
  return [
    server.address,
    server.description,
    server.host,
    server.username,
    server.group.name,
    server.organization.name,
    server.ownerName,
  ]
}

export function groupTexts(group: SshGroupItem): SearchTexts {
  return [
    group.name,
    group.description,
    ...namesOf(group.servers),
    ...namesOf(group.organizations),
  ]
}

export function credentialRowTexts(credential: SshCredentialItem): SearchTexts {
  return [
    credential.name,
    credential.description,
    credential.username,
    ...namesOf(credential.servers),
    ...namesOf(credential.organizations),
  ]
}

export function sharedCredentialTexts(
  credential: SharedSshCredentialItem
): SearchTexts {
  return [
    credential.reference,
    credential.description,
    credential.username,
    credential.ownerName,
  ]
}
