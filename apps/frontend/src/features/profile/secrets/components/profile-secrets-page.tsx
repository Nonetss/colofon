import { ProfileSecretsContent } from "@/features/profile/secrets/components/profile-secrets-content"
import { QueryProvider } from "@/providers/query-provider"

export function ProfileSecretsPage() {
  return (
    <QueryProvider>
      <ProfileSecretsContent />
    </QueryProvider>
  )
}
