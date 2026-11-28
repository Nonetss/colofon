import { AdminContentRepositoriesContent } from "@/features/admin/content-repositories/components/admin-content-repositories-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminContentRepositoriesPage() {
  return (
    <QueryProvider>
      <AdminContentRepositoriesContent />
    </QueryProvider>
  )
}
