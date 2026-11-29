## 1. Tickets and checks

- [x] 1.1 `tickets.ts`, with tests: single use, expiry, per-user limit
- [x] 1.2 `preparedCall`/`sendPreparedCall`, `requestUpload` and `multipartFields`, with tests of each refusal

## 2. Upload and tool

- [x] 2.1 `v1/mcp/upload.ts`, with tests: bytes unchanged, masking, every refusal sending nothing
- [x] 2.2 `api_upload`, with tests of the command and of hostile names
- [x] 2.3 Backend route and gateway matcher

## 3. Texts

- [x] 3.1 MCP instructions, `colofon` skill, `stack` references

## 4. Validation

- [x] 4.1 check-types, Biome and `bun run test`
