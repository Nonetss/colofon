import type {
  MyRepository,
  SharedRepository,
} from "@/features/profile/repositories/model/types"
import type { SearchTexts } from "@/lib/search/text-search"

export function myRepositoryTexts(repository: MyRepository): SearchTexts {
  return [
    repository.name,
    repository.slug,
    repository.url,
    ...repository.organizations.map((organization) => organization.name),
  ]
}

export function sharedRepositoryTexts(
  repository: SharedRepository
): SearchTexts {
  return [repository.name, repository.slug, repository.organization]
}
