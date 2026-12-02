import { ProfileApiKeysContent } from "@/features/profile/api-keys/components/profile-api-keys-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileApiKeysPage({ isAdmin }: { isAdmin: boolean }) {
  return (
    <QueryProvider>
      <ProfileApiKeysContent isAdmin={isAdmin} />
    </QueryProvider>
  )
}
