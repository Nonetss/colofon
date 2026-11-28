## Context

`add-openapi-apis` stores one credential row per API (`open_api_credential`). Its `kind` is plain text, its header name, parameter name or username are plain columns, and its secret parts are one encrypted JSON object. A call turns the credential into one header or one query parameter (`applicationOf` in `v1/openapi/credential.ts`). `readDocument` (`document.ts`) accepts JSON or YAML only. `executeApiCall` (`executor.ts`) refuses any non-`GET`/`HEAD`/`OPTIONS` operation of an API that doesn't allow writing.

Komodo 2.3 serves its OpenAPI 3.1 document (363 operations) only inside `/docs`, as `<script id="api-reference" type="application/json">`. It authenticates with `X-Api-Key` plus `X-Api-Secret`, and tags its operations `read` (141, all `POST`), `write`, `execute` and `auth`.

## Goals / Non-Goals

**Goals:**

- A credential kind that sends any set of headers and query parameters, each with its own secret value.
- Read a document embedded in an HTML reference page.
- Let a read-only API call the operations its owner marks as reading, by tag.
- Leave existing APIs and credentials working unchanged.

**Non-Goals:**

- Login flows: exchanging a user and password for a token, or refreshing an expiring token.
- Following a page's link to its document (Swagger UI's `url:`, Scalar's `data-url`). Only an embedded document is read.
- Marking single operations, or path prefixes, as reading.
- Turning existing credentials into `custom`.

## Decisions

### `custom` is a new kind, beside the four that exist

- **The kind.** `custom` holds `parts: { location: "header" | "query", name, value }[]`, 1 to 10 of them. The four existing kinds stay, because they are the common case and their forms are simpler.
- **Why not one general kind.** Replacing them all by one would make a bearer token two fields, and would need a data migration.
- **What's shown in the clear.** The part locations and names go in a new plain column, `open_api_credential.parts` (`jsonb`, `{ location, name }[]`). That way `list` can show them without decrypting.
- **What's encrypted.** The values go in the same ciphertext as today: one JSON object keyed by `<location>:<name>`, the header name lowercased. That key makes "keep the stored value of the part with the same location and name" a lookup.
- **Rejected: names inside the ciphertext.** That needs no new column, but every `list` would then have to decrypt every credential to show the names, and an unreadable key would hide them.

### `CredentialApplication` carries lists

- **The type.** `header` and `query` become `headers: { name, value }[]` and `query: { name, value }[]`. The other kinds give one entry, `custom` gives one per part.
- **The executor.**
  - It sets every entry.
  - It refuses an agent header or query parameter that matches any entry: headers ignoring case, query names exactly.
  - It masks every value.

### The embedded document is found by script blocks

- **When it applies.** Only when the text parses as neither a JSON nor a YAML document, so HTML that a YAML parser reads as a plain string falls through to this step.
- **How the block is found.** `readDocument` scans `<script …type="application/json"…>…</script>` blocks in order, with a non-greedy regex on attribute order-independent tags. The first whose content parses as JSON and has `openapi` or `swagger` wins.
- **What happens next.** The rest (version check, upgrade, servers) is unchanged.
- **Why no HTML parser.** Script contents aren't entity-encoded, so a parser would add a dependency for nothing. The 10 MB cap already bounds the scan.
- **Rejected: a separate "document inside a page" switch.** Detecting the format is enough.

### Read tags live on the API

- **Storage.** `open_api.read_tags` (`text[]`, not null, default `{}`), at most 20 entries.
- **Saving.**
  - On create, update and the MCP's `api_save`, after the document is read, each tag must be one some operation of the document has. Otherwise the save is refused with `BAD_REQUEST` naming the unknown tags.
  - A refresh drops the tags the new document lost instead of failing.
- **Where the rule lives.** In `operations.ts`: `countsAsReading(operation, readTags)` is true for `GET`/`HEAD`/`OPTIONS` or an operation with one of the tags.
  - The executor's write check uses it.
  - `v1.openApi.operations` returns it as `reading`.
  - `api_operations` marks the operations that are not callable on a read-only API.
- **The body check is unchanged.** A body on `GET`/`HEAD`/`OPTIONS` stays refused; a `POST` read sends its body as usual.
- **Rejected: path prefixes (`/read/`).** They are more general, but typo-prone and not shown anywhere in the document. Tags are listed by `api_operations` and can be validated against the document.

### The form

- **Key parts.** The kind select gains "Varias cabeceras y parámetros". Its section is a row list (location select, name, value, remove) with an "Añadir" button, kept as a list of rows in the form's values (the form uses `useDialogForm`). On edit the rows start with the stored locations and names and empty values. The update sends the whole list, with `value` only where typed.
- **Read tags.**
  - They are a comma-separated text input.
  - On edit, the form reads the API's operations (the hook the operations sheet already uses) and shows the document's tags as chips that add or remove a tag.
  - On create no document exists yet, so the input is free text and the server validates it.
- **Labels.** The columns show the parts as `Cabeceras X-Api-Key, X-Api-Secret` and the read tags beside "Solo lectura".

### Migration

- **What changes.** Two nullable or defaulted columns, `open_api.read_tags` and `open_api_credential.parts`, so existing rows stay valid.
- **Who does it.** The agent edits `packages/db/src/schema/openapi/openapi.ts` only. The user generates and applies the migration.

## Risks / Trade-offs

- [A page with several JSON blocks, one an unrelated OpenAPI example] → the first block holding a document wins. Pointing `specUrl` at the real file avoids it, where there is one.
- [Read tags trust the document's tagging] → a tag that mixes reads and writes would let writes through on a read-only API. The form and the spec say read tags are the owner's choice. Komodo's `read` tag holds only reads.
- [Komodo's `/docs` page may change format] → a refresh failure keeps the stored document and records the error, as for any API.
- [Keys typed into `api_save` stay in the agent's conversation] → this is unchanged from `add-openapi-apis`, and the user accepted it there.
