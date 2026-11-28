import { PageShell } from "@/components/shared/layout/page-shell"
import { ProfileMcpServersContent } from "@/features/profile/mcp-servers/components/profile-mcp-servers-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileMcpServersPage() {
  return (
    <QueryProvider>
      <PageShell>
        <ProfileMcpServersContent />
      </PageShell>
    </QueryProvider>
  )
}
