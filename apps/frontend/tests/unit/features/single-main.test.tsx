import { describe, expect, mock, test } from "bun:test"
import type { ComponentType } from "react"
import { renderToStaticMarkup } from "react-dom/server"

// Astro provides this module at build time; nothing here navigates.
mock.module("astro:transitions/client", () => ({
  navigate: async () => {},
}))

// Imported after the mock above, which their import graph needs.
const { PageShell } = await import("@/components/shared/layout/page-shell")
const { AdminShell } = await import("@/features/admin/shell")
const { AdminOverviewPage } = await import("@/features/admin/overview")
const { AdminUsersPage } = await import("@/features/admin/users")
const { AdminApiKeysPage } = await import("@/features/admin/api-keys")
const { AdminContentRepositoriesPage } = await import(
  "@/features/admin/content-repositories"
)
const { AdminGitPage } = await import("@/features/admin/git")
const { AdminGitRepositoryPage } = await import(
  "@/features/admin/git-repository"
)
const { ProfileAgentSkillsPage } = await import(
  "@/features/profile/agent-skills"
)
const { ProfileApiKeysPage } = await import("@/features/profile/api-keys")
const { ProfileMcpServersPage } = await import("@/features/profile/mcp-servers")
const { ProfileNoticesPage } = await import("@/features/profile/notices")
const { ProfileOrganizationsPage } = await import(
  "@/features/profile/organizations"
)
const { ProfileRepositoriesPage } = await import(
  "@/features/profile/repositories"
)
const { ProfileSecretsPage } = await import("@/features/profile/secrets")
const { ProfileSshPage } = await import("@/features/profile/ssh")

function HostedRepositoryPage() {
  return <AdminGitRepositoryPage slug="docs" />
}

function ApiKeysPage() {
  return <ProfileApiKeysPage isAdmin={false} />
}

const user = {
  id: "user-1",
  name: "Ada",
  email: "ada@example.com",
  emailVerified: true,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
}

// Server rendering runs no effects, so no page reads anything.
function mainCount(markup: string): number {
  return markup.split("<main").length - 1
}

describe("one <main> per route", () => {
  test("the admin shell adds none to the page's own", () => {
    const markup = renderToStaticMarkup(
      <AdminShell nameApp="colofon" currentPath="/admin" user={user}>
        <PageShell>contenido</PageShell>
      </AdminShell>
    )

    expect(mainCount(markup)).toBe(1)
  })

  const pages: [string, ComponentType][] = [
    ["/admin", AdminOverviewPage],
    ["/admin/users", AdminUsersPage],
    ["/admin/api-keys", AdminApiKeysPage],
    ["/admin/content", AdminContentRepositoriesPage],
    ["/admin/git", AdminGitPage],
    ["/admin/git/[repo]", HostedRepositoryPage],
    ["/me/skills", ProfileAgentSkillsPage],
    ["/me/api-keys", ApiKeysPage],
    ["/me/mcp", ProfileMcpServersPage],
    ["/me/organizations", ProfileOrganizationsPage],
    ["/me/avisos", ProfileNoticesPage],
    ["/me/repositories", ProfileRepositoriesPage],
    ["/me/secrets", ProfileSecretsPage],
    ["/me/ssh", ProfileSshPage],
  ]

  test.each(pages)("%s renders exactly one", (_route, Page) => {
    expect(mainCount(renderToStaticMarkup(<Page />))).toBe(1)
  })
})
