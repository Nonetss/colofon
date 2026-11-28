import type { AppRouterClient } from "@nonete/api/router"

type ContentClient = AppRouterClient["v1"]["content"]

export type MyRepositories = Awaited<
  ReturnType<ContentClient["listMyRepositories"]>
>

export type MyRepository = MyRepositories[number]

export type CreateMyRepositoryInput = Parameters<
  ContentClient["createMyRepository"]
>[0]

export type UpdateMyRepositoryInput = Parameters<
  ContentClient["updateMyRepository"]
>[0]

export type ShareMyRepositoryInput = Parameters<
  ContentClient["shareMyRepository"]
>[0]

export type SetMyRepositoryEditingInput = Parameters<
  ContentClient["setMyRepositoryEditing"]
>[0]

export type SharedRepositories = Awaited<
  ReturnType<ContentClient["listSharedRepositories"]>
>

export type SharedRepository = SharedRepositories[number]

export type UpdateSharedRepositoryPathInput = Parameters<
  ContentClient["updateSharedRepositoryPath"]
>[0]
