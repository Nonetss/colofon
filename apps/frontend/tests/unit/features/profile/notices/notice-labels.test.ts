import { describe, expect, test } from "bun:test"
import {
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
