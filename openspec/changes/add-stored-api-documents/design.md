## Context

`open_api.document` holds the downloaded document upgraded to OpenAPI 3.1 as `jsonb`; operations and calls read only that. `spec_url` is required and drives creating and refreshing. See proposal.md for motivation.

## Goals / Non-Goals

**Goals:** hold a hand-written document with the same operations, calls, keys and sharing as a downloaded one, editable from the web and by the agent.

**Non-Goals:** an editor of operations one by one; version history of documents; running generator scripts; editing a downloaded document in place; members reading a shared API's document.

## Decisions

- **The source is whether `spec_url` is set.** Null means the document is stored here. No extra `source` column to keep consistent.
- **The text has its own table, `open_api_document`**, one row per API with an own document, as the credential has its own. It is the exception and can be megabytes long, so it is read only to edit or download it. Alternative considered: a `document_text` column on `open_api`, rejected because every read of an API would carry it. The parsed `document` stays on `open_api` for every API.
- **Keep the text as written** besides the parsed `document`. `jsonb` reorders keys and the upgrade rewrites 3.0 and Swagger 2.0, so the parsed form isn't something a person can keep editing. Alternative considered: render the `jsonb` back, rejected for that reason.
- **Same reader.** The text goes through `readDocument` without a spec URL: only absolute servers resolve, otherwise the API needs `baseUrl`. 10 MB, as a download.
- **Big documents travel outside the tool call**, with the tickets of `api_upload` and the `/mcp/upload` route, so no public route is added. A ticket gains a kind: `call` (as today), `save` (receive a document and save the API with the ticket's other fields) and `download` (`GET` the stored text). The `save` ticket holds the key in memory for its five minutes, as a call ticket holds its parameters.
- **`api_save` gets a flag (`uploadDocument`), not a new write tool.** Nothing is saved until the file arrives; the save is the same `saveApiByName`.
- **`api_document` answers inline up to 100 KB** (the cap of `api_operation`), else with a `curl` download command. A cut document would be useless to edit.
- **Body limit per request, not global.** `RequestLimitHandlerPlugin` takes a fixed number, so `/rpc` uses a second handler with 25 MB (the text plus JSON escaping) for signed-in requests to `openApi.create` and `openApi.update`. `/api/*` keeps 1 MB: agents write documents through the MCP.
- **Web editor is a plain textarea.** The document may be YAML and megabytes long; the highlighted JSON editor fits neither.

## Risks / Trade-offs

- A multi-megabyte textarea can type slowly → loading a file and saving stays fine; big documents are normally replaced whole.
- Saving replaces the whole document with no history → the owner can download it first; history is out of scope.

## Migration Plan

The user generates and applies the migration (`spec_url` drops `NOT NULL`, `open_api_document` created). Existing rows need no data change. Rolling back needs every stored API deleted or given a URL first.
