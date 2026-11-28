import { ProfileOrganizationsContent } from "@/features/profile/organizations/components/profile-organizations-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileOrganizationsPage() {
  return (
    <QueryProvider>
      <ProfileOrganizationsContent />
    </QueryProvider>
  )
}
