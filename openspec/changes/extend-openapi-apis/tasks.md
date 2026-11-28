## 1. Database (schema only)

- [x] 1.1 Add `read_tags` (`text[]`, not null, default empty) to `open_api` and `parts` (`jsonb`, `{ location, name }[]`, nullable) to `open_api_credential` in `packages/db/src/schema/openapi/openapi.ts`, with the comments saying what each holds. Verify that `bun run check-types` passes.
- [x] 1.2 Update `openApiRow`/`openApiCredentialRow` in `packages/db/testing/rows.ts` with the new columns' defaults. Verify that `bun run check-types` passes.
- [x] 1.3 Stop and ask the user to generate and apply the migration. The agent doesn't run `db:generate`. Verify that the user confirms.

## 2. Credential

- [x] 2.1 In `v1/openapi/credential.ts`, add the `custom` kind:
  - its secret type `{ kind: "custom", parts: { location, name, value }[] }`;
  - `columnsOf` writing `parts` (locations and names), encryption keyed by `<location>:<name>` with header names lowercased, and `decryptApiCredential` rebuilding the parts from the column and the values.
  Verify with tests in `tests/v1/openapi/credential.test.ts`: round trip, a missing value giving `null`, and existing kinds unchanged.
- [x] 2.2 Change `CredentialApplication` to `headers: { name, value }[]` and `query: { name, value }[]`, with `applicationOf` giving one entry per part for `custom` and masking every value. Verify with tests for each kind.
- [x] 2.3 In `v1/openapi/input.ts`, add the `custom` schemas for create and update:
  - 1 to 10 parts;
  - header names under the header rules, query names under the parameter rules;
  - no repeated `location` + `name` (headers ignoring case);
  - on update, the value is optional per part.
  Verify with tests for a forbidden header, a repeated part and too many parts.

## 3. Document and operations

- [x] 3.1 In `v1/openapi/document.ts`, make `readDocument` fall back, when the text is neither a JSON nor a YAML document, to the first `<script type="application/json">` block holding an OpenAPI or Swagger document. Verify with tests in `tests/v1/openapi/document.test.ts`: a Scalar page, a page with an unrelated JSON block first, and a page without one (still refused).
- [x] 3.2 In `v1/openapi/operations.ts`, add `countsAsReading(operation, readTags)` and a helper giving the document's tag set. Verify with tests for `GET`, a tagged `POST` and an untagged `POST`.

## 4. Store, handler and output

- [x] 4.1 In `v1/openapi/store.ts`, write and update `parts`:
  - merge a `custom` update by location and name, keeping stored values, and refuse a part without a value that has no stored one;
  - refuse a changed kind without every value.
  Verify with tests in `tests/v1/openapi/store.test.ts`: create, add a part, rename a part without a value (refused), and switching from `bearer`.
- [x] 4.2 Store `readTags`:
  - on create and update, validate them against the downloaded or stored document (`BAD_REQUEST` naming the unknown ones);
  - on refresh, drop the tags the new document lost.
  Verify with tests for an unknown tag (nothing written) and a refresh dropping one.
- [x] 4.3 In `input.ts`/`output.ts`/`handler.ts`:
  - add `readTags` to create and update input;
  - add `readTags` and the credential's `parts` to the `api` and `sharedApi` outputs (the shared one without where the key goes);
  - add `reading` to each operation of `v1.openApi.operations`.
  Verify with `tests/v1/openapi/handler.test.ts`.

- [x] 4.4 Fix: an update that only changes the credential (e.g. `api_save` with just a new `bearer` token) fails with "No values to set", because it updates `open_api` with an empty set. Skip the `open_api` update when no column of it changes (or set `updatedAt` only). Verify with a store test that fails before the fix: an update with only a new token writes the credential and answers the saved API.

## 5. Calls and MCP tools

- [x] 5.1 In `v1/openapi/executor.ts`:
  - apply every header and query entry of the credential;
  - refuse agent headers and parameters that match any entry;
  - let operations that count as reading through on a read-only API.
  Verify with tests in `tests/v1/openapi/executor.test.ts`: a `custom` call carrying both headers, an overridden part refused, a tagged `POST` sent on a read-only API, an untagged `POST` refused, and a part's value masked.
- [x] 5.2 In `v1/mcp/tools/openapi.ts`:
  - `apis` and `api_save` show the read tags;
  - `api_save` accepts `readTags` and the `custom` credential, and its text names every part (never a value);
  - `api_operations` marks the operations a read-only API can't call.
  Verify with tests in `tests/v1/mcp/tools/openapi.test.ts`.

## 6. Frontend

- [x] 6.1 In `features/openapi/manage/model/openapi-forms.ts`, add the "Varias cabeceras y parámetros" option, the parts in `ApiFormValues` (location, name, value) and `readTags` text:
  - problems per part (name rules, repeated part, missing value where needed);
  - the create input with every part, and the update input with the whole list and values only where typed;
  - `readTags` parsed from the comma-separated text.
  Verify with tests in `tests/unit/features/openapi/openapi-forms.test.ts`.
- [x] 6.2 In `components/api-form-dialog.tsx`, add the parts row list (location select, name, value, remove, "Añadir") with `useFieldArray`, and the read tags input. On edit, chips from the API's operations' tags add or remove a tag. Verify that `bun run check-types` and Biome pass.
- [x] 6.3 Show the read tags and the parts in `profile/apis` columns and labels (`Cabeceras X-Api-Key, X-Api-Secret`), and mark the operations that count as reading in `api-operations-sheet.tsx`. Verify that `bun run check-types`, Biome and `bun run tailwind:check` pass.

## 7. Docs and validation

- [x] 7.1 Update `.agents/skills/stack/references/api/mcp.md` with the `custom` key, the embedded document and the read tags. Verify that every path it cites exists.
- [x] 7.2 Run `bun run check-types`, Biome and `bun run test`, and `openspec validate extend-openapi-apis --strict`. Verify that all pass.
