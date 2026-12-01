import type { AppRouterClient } from "@nonete/api/router"

type ApiClient = AppRouterClient["v1"]["openApi"]

export type OpenApiList = Awaited<ReturnType<ApiClient["list"]>>
export type OpenApiItem = OpenApiList["apis"][number]
export type SharedOpenApiItem = OpenApiList["shared"][number]
export type OpenApiStatus = OpenApiItem["status"]
export type OpenApiCredentialPlace = NonNullable<OpenApiItem["credential"]>
export type OpenApiCredentialKind = OpenApiCredentialPlace["kind"]
export type OpenApiClientAuth = NonNullable<
  OpenApiCredentialPlace["clientAuth"]
>
export type OpenApiCreateInput = Parameters<ApiClient["create"]>[0]
export type OpenApiUpdateInput = Parameters<ApiClient["update"]>[0]
export type OpenApiShareInput = Parameters<ApiClient["share"]>[0]
export type OpenApiOperation = Awaited<
  ReturnType<ApiClient["operations"]>
>["operations"][number]
