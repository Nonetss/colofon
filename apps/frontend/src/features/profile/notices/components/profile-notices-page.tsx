import { ProfileNoticesContent } from "@/features/profile/notices/components/profile-notices-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileNoticesPage() {
  return (
    <QueryProvider>
      <ProfileNoticesContent />
    </QueryProvider>
  )
}
