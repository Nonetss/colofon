import { ProfileSshContent } from "@/features/profile/ssh/components/profile-ssh-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileSshPage() {
  return (
    <QueryProvider>
      <ProfileSshContent />
    </QueryProvider>
  )
}
