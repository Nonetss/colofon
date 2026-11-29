import type { OpenApiItem, SharedOpenApiItem } from "@/features/openapi/manage"
import type { SearchTexts } from "@/lib/search/text-search"

export function apiTexts(api: OpenApiItem): SearchTexts {
  return [
    api.name,
    api.description,
    api.effectiveBaseUrl,
    ...api.organizations.map((organization) => organization.name),
  ]
}

export function sharedApiTexts(api: SharedOpenApiItem): SearchTexts {
  return [
    api.address,
    api.description,
    api.effectiveBaseUrl,
    api.ownerName,
    api.organization.name,
  ]
}
