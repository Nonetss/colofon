import { describe, expect, test } from "bun:test"
import { withOrganizations } from "@/features/profile/ssh/model/ssh-sharing"

const acme = { id: "o1", name: "Acme", slug: "acme" }
const beta = { id: "o2", name: "Beta", slug: "beta" }
const groups = [
  { id: "g1", organizations: [acme] },
  { id: "g2", organizations: [acme, beta] },
  { id: "g3", organizations: [] },
]

function organizationsOf(groupIds: string[]) {
  const servers = [{ groups: groupIds.map((id) => ({ id })) }]
  return withOrganizations(servers, groups).map((each) => each.organizations)
}

describe("withOrganizations", () => {
  test("gives a server each organization of its groups, once", () => {
    expect(organizationsOf(["g1", "g2"])).toEqual([[acme, beta]])
  })

  test("leaves a server no organization reaches with none", () => {
    expect(organizationsOf([])).toEqual([[]])
    expect(organizationsOf(["g3", "unknown"])).toEqual([[]])
  })
})
