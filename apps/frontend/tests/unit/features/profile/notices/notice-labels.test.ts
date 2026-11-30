import { describe, expect, test } from "bun:test"
import {
  audienceLabel,
  placeLabel,
  windowLabel,
} from "@/features/profile/notices/model/notice-labels"
import { formatDateTime } from "@/lib/format/date-time"

const acme = { name: "Acme" }
const server = { kind: "ssh_server" as const, name: "proxmox-1" }

describe("placeLabel", () => {
  test("an organization notice to everyone, or to named members", () => {
    expect(
      placeLabel({
        organization: acme,
        resource: null,
        wholeOrganization: true,
      })
    ).toBe("Acme · Toda la organización")
    expect(
      placeLabel({
        organization: acme,
        resource: null,
        wholeOrganization: false,
      })
    ).toBe("Acme")
  })

  test("a resource notice names the resource and its audience", () => {
    expect(
      placeLabel({
        organization: null,
        resource: server,
        wholeOrganization: true,
      })
    ).toBe("Servidor proxmox-1 · Todos los que lo usan")
    expect(
      placeLabel({
        organization: null,
        resource: { kind: "api", name: "grafana" },
        wholeOrganization: false,
      })
    ).toBe("API grafana")
  })
})

describe("windowLabel", () => {
  const start = "2026-11-30T18:00:00.000Z"
  const end = "2026-11-30T19:00:00.000Z"

  test("both ends, one, or none", () => {
    expect(windowLabel({ startsAt: start, endsAt: end })).toBe(
      `De ${formatDateTime(start)} a ${formatDateTime(end)}`
    )
    expect(windowLabel({ startsAt: null, endsAt: end })).toBe(
      `Hasta ${formatDateTime(end)}`
    )
    expect(windowLabel({ startsAt: start, endsAt: null })).toBe(
      `Desde ${formatDateTime(start)}`
    )
    expect(windowLabel({ startsAt: null, endsAt: null })).toBeNull()
  })
})

describe("audienceLabel", () => {
  test("a whole organization, by its name", () => {
    expect(
      audienceLabel(
        { organization: acme, resource: null, wholeOrganization: true },
        "Ana"
      )
    ).toBe("toda la organización Acme")
  })

  test("everyone who uses a resource, with its article", () => {
    expect(
      audienceLabel(
        { organization: null, resource: server, wholeOrganization: true },
        "Ana"
      )
    ).toBe("todos los que usan el servidor proxmox-1")
    expect(
      audienceLabel(
        {
          organization: null,
          resource: { kind: "api", name: "grafana" },
          wholeOrganization: true,
        },
        "Ana"
      )
    ).toBe("todos los que usan la API grafana")
  })

  test("named recipients, and where", () => {
    expect(
      audienceLabel(
        { organization: acme, resource: null, wholeOrganization: false },
        "Ana, Luis"
      )
    ).toBe("Ana, Luis · Acme")
    expect(
      audienceLabel(
        { organization: null, resource: server, wholeOrganization: false },
        "ti"
      )
    ).toBe("ti · Servidor proxmox-1")
  })
})
