import { AdminOverviewContent } from "@/features/admin/overview/components/admin-overview-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminOverviewPage() {
  return (
    <QueryProvider>
      <AdminOverviewContent />
    </QueryProvider>
  )
}
