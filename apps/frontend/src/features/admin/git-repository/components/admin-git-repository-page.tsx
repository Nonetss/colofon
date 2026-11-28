import { AdminGitRepositoryContent } from "@/features/admin/git-repository/components/admin-git-repository-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminGitRepositoryPage({ slug }: { slug: string }) {
  return (
    <QueryProvider>
      <AdminGitRepositoryContent slug={slug} />
    </QueryProvider>
  )
}
