## Why

Some APIs with an OpenAPI document still can't be registered in `/me/apis`. Komodo is the first case:

- it serves its document inside its `/docs` page, not as a file;
- its key is two headers (`X-Api-Key` and `X-Api-Secret`), and an API's credential only fills one;
- even its reads are `POST` (`/read/ListServers`…), so a read-only API can't call any of them, and allowing writing also opens `/write` and `/execute`.

These cases call for a general key, like a secret's fields, and a way to say which `POST` operations only read.

## What Changes

- **A general key, the `custom` kind.** It holds a list of 1 to 10 parts. Each part is a header or a query parameter, with its name and its own encrypted value, and every call carries all of them. It sits beside `bearer`, `header`, `query` and `basic`, which stay as they are. Editing keeps a part's stored value when the edit leaves it out.
- **A document inside an HTML page.** When the downloaded text is neither JSON nor YAML but an HTML page, the platform reads the first `<script type="application/json">` block of the page that holds an OpenAPI or Swagger document. That is how Scalar pages, such as Komodo's `/docs`, carry it.
- **Read tags.** Each API gets a list of the document's tags whose operations count as reading, whatever their method, so they can be called without allowing writing (`read` for Komodo). Tags the document doesn't have are refused when saving.
- **Where they show:**
  - `v1.openApi.create`/`update`/`list`, the `/me/apis` form, and the MCP's `apis`, `api_operations` and `api_save` tools all carry the new kind and the read tags.
  - `api_operations` marks the operations that count as reading.
- **A simpler `/me/apis`.** The tables show only each API's name, status, description and operation count; the operations sheet groups them by tag, with each method in its own color.
- **Registering Komodo.** Once deployed, Komodo is registered with its document from `/docs`, its two headers and the read tag `read`.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `openapi-apis`:
  - "API shape" gains the read tags.
  - "Credential" gains the `custom` kind.
  - "Downloading the document" reads a document embedded in an HTML page.
  - "Managing one's own APIs" and "APIs page" show the parts and the read tags.
- `openapi-calls`:
  - "Building the request" applies every part of a `custom` key.
  - "Checks before sending" refuses the headers and parameters that key sets, and lets operations with a read tag through on a read-only API.
  - "Sending and the response" masks every part.
  - "APIs tool", "Operations tool" and "Saving and deleting APIs" carry the read tags and the new kind.

## Impact

- **`packages/db`** (schema only; the user generates the migration):
  - `open_api.read_tags` (`text[]`, not null, default empty);
  - `open_api_credential.parts` (`jsonb`, the part locations and names of a `custom` key).
- **`packages/api`:** `v1/openapi/` (`credential.ts`, `document.ts`, `input.ts`, `output.ts`, `store.ts`, `executor.ts`, `operations.ts`), `v1/mcp/tools/openapi.ts`, and their tests.
- **`apps/frontend`:** `features/openapi/manage` (form model, dialog) and `features/profile/apis` (columns, labels), and their tests.
- **Data and dependencies:** existing APIs and credentials are unchanged. No new dependency.
