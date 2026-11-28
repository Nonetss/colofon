import { ProfileApisContent } from "@/features/profile/apis/components/profile-apis-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileApisPage() {
  return (
    <QueryProvider>
      <ProfileApisContent />
    </QueryProvider>
  )
}
