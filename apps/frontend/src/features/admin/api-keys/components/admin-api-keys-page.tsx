import { AdminApiKeysContent } from "@/features/admin/api-keys/components/admin-api-keys-content"
import { QueryProvider } from "@/providers/query-provider"

export function AdminApiKeysPage() {
  return (
    <QueryProvider>
      <AdminApiKeysContent />
    </QueryProvider>
  )
}
