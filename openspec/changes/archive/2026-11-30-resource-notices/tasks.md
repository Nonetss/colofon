## 1. Schema

- [x] 1.1 `notice`: `organization_id` nullable, `resource_kind`, `resource_id`, `resource_name`, `level`, `starts_at`, `ends_at`, the resource index; defaults in `noticeRow`
- [x] 1.2 Ask the user to generate and apply the migration

## 2. API

- [x] 2.1 `src/v1/notice/resource.ts`: `resolveNoticeResource`, `resourceAudience`, `relatedResources`
- [x] 2.2 `src/v1/notice/timing.ts`: `noticeTiming` (window, expiry and its refusals)
- [x] 2.3 Inputs and outputs: `resource`, `level`, `startsAt`, `endsAt` on `send`; the nullable organization, resource, level and window on every notice; `about`
- [x] 2.4 Handler: `send` with a resource, the take's membership rule, the lists and replies with a null organization, `about`
- [x] 2.5 Router: `about`
- [x] 2.6 Text: level, window and resource in `noticesText`, and `resourceNoticesText`
- [x] 2.7 Tests: resource, timing, handler and text

## 3. MCP

- [x] 3.1 `notify`: the new inputs, text and description; `NoticeClient` with `about`
- [x] 3.2 `ssh`, `api_call` and `commit_files` append the notices about their resource, swallowing a failure of `about`
- [x] 3.3 Instructions line; tests of the tools and of the counts

## 4. Setup, skill and docs

- [x] 4.1 `/llms.txt` «Los avisos», the `colofon` skill, `.agents/skills/stack/references/api/mcp.md`

## 5. Frontend

- [x] 5.1 `model/notice-labels.ts` (resource, level and window labels) with tests
- [x] 5.2 Sent and received cards show the resource, the level and the window

## 6. Validation

- [x] 6.1 `check-types`, Biome on the touched paths, `bun run test`
