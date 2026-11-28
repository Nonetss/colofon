import { AdminGitContent } from "@/features/admin/git/components/admin-git-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminGitPage() {
  return (
    <QueryProvider>
      <AdminGitContent />
    </QueryProvider>
  )
}
