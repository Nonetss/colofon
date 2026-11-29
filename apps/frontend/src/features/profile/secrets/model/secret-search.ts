import type {
  SecretListItem,
  SharedSecretItem,
} from "@/features/secrets/manage"
import type { SearchTexts } from "@/lib/search/text-search"

// What a secret is searched by: its names and where it goes. Its values never
// reach the browser.

export function secretTexts(secret: SecretListItem): SearchTexts {
  return [
    secret.name,
    secret.description,
    ...secret.fields,
    ...secret.origins,
    ...secret.organizations.map((organization) => organization.name),
  ]
}

export function sharedSecretTexts(secret: SharedSecretItem): SearchTexts {
  return [
    `${secret.prefix}${secret.name}`,
    secret.description,
    ...secret.fields,
    ...secret.origins,
    secret.ownerName,
    secret.organization.name,
  ]
}
