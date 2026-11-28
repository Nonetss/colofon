import type { SshGroupItem, SshServerItem } from "@/features/ssh/manage"

// A server is shared through its groups: the organizations it reaches are
// those of the groups that hold it.

type Organization = SshGroupItem["organizations"][number]

/** One of the user's servers with the organizations that can use it. */
export type SshServerRow = SshServerItem & { organizations: Organization[] }

export function withOrganizations<TServer extends { groups: { id: string }[] }>(
  servers: TServer[],
  groups: { id: string; organizations: Organization[] }[]
): (TServer & { organizations: Organization[] })[] {
  return servers.map((server) => {
    const held = new Set(server.groups.map((group) => group.id))
    const organizations = new Map<string, Organization>()
    for (const group of groups) {
      if (!held.has(group.id)) continue
      for (const organization of group.organizations) {
        organizations.set(organization.id, organization)
      }
    }
    return { ...server, organizations: [...organizations.values()] }
  })
}
