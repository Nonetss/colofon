import { AdminUsersContent } from "@/features/admin/users/components/admin-users-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminUsersPage() {
  return (
    <QueryProvider>
      <AdminUsersContent />
    </QueryProvider>
  )
}
