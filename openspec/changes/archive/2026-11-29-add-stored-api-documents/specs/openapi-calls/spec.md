## ADDED Requirements

### Requirement: Uploading a document

`api_save` with `uploadDocument` SHALL store nothing and SHALL return a ticket and a `curl` command that sends a file to `<origin>/mcp/upload`. It SHALL NOT be combined with `document` or `specUrl`. `POST` or `PUT` there with that ticket SHALL save the API as `api_save` would with the received text as its `document`, and answer `200` with `api_save`'s text. It SHALL refuse, storing nothing: an empty body (`400`), one over 10 MB (`413`), and a save the checks refuse (`422`, with the message).

#### Scenario: A document too big for a tool call

- **WHEN** an agent calls `api_save` with name `nas` and `uploadDocument`, and runs the command with a 3 MB document
- **THEN** `nas` SHALL be stored with that document, and the command's output SHALL show its operation count

#### Scenario: A document ticket can't call

- **WHEN** a ticket from `api_upload` is used with `GET`
- **THEN** the answer SHALL be `405` and nothing SHALL be sent or returned

### Requirement: Document tool

While the APIs are on, the MCP SHALL serve an `api_document` tool that takes the `name` of one of the caller's own APIs and returns its stored document: the text itself up to 100 KB, else a `curl` command with a ticket whose `GET` on `<origin>/mcp/upload` returns it. An API with a spec URL SHALL be a tool error saying where its document comes from, and a name the caller has no API of (a shared one included) a tool error saying so. It SHALL be declared read-only and idempotent.

#### Scenario: Editing from the agent

- **WHEN** an agent calls `api_document` on `otf`, changes the text and saves it with `api_save`
- **THEN** `otf` SHALL list the changed operations

## MODIFIED Requirements

### Requirement: Saving and deleting APIs

While the APIs are on, the MCP SHALL serve an `api_save` tool that creates or updates one of the caller's own APIs by `name`, taking the optional `description`, `specUrl`, `document` (or `uploadDocument`, see `Uploading a document`), `baseUrl`, `credential`, `allowWrite` and `readTags` of `v1.openApi.update` (`openapi-apis`). When the caller has no API of that name it SHALL create one, which SHALL need one of `specUrl`, `document` and `uploadDocument` and, with a `credential`, every part of its kind; otherwise it SHALL update it, keeping what the call leaves out, exactly as `v1.openApi.update` does (a new `specUrl` downloads the document again, an omitted credential is kept, `null` removes it, omitted secret parts keep the stored ones). It SHALL go through the same checks and downloads as the procedures, and SHALL NOT change the API's sharing. Its text SHALL say whether the API was created or saved, its document's title, base URL, operation count, where its key goes (never the key), its methods and its read tags, and that sharing is managed only on the profile page. It SHALL be declared not read-only, not destructive, not idempotent and open-world.

The MCP SHALL serve an `api_delete` tool that deletes one of the caller's own APIs by `name`, with its credential and shares, declared destructive, idempotent and closed-world. A name the caller has no API of SHALL be a tool error saying so; a shared API SHALL NOT be deleted.

A refusal (a document that can't be read, a name taken, a missing part of the key, an unknown read tag, the feature off) SHALL be a tool error with the procedures' Spanish message, storing nothing. Both tools SHALL accept the caller's API key, unlike the procedures, which need a browser session.

#### Scenario: The agent registers an API with its key

- **WHEN** an agent calls `api_save` with name `playbook`, a `specUrl` and the credential `{ "kind": "header", "headerName": "X-Api-Key", "value": "…" }`
- **THEN** `playbook` SHALL be stored with its document and its key encrypted, and the text SHALL show `header X-Api-Key` and no key

#### Scenario: The agent registers Komodo

- **WHEN** an agent calls `api_save` with name `komodo`, the `specUrl` of its `/docs` page, a `custom` credential with `X-Api-Key` and `X-Api-Secret` and read tags `["read"]`
- **THEN** `komodo` SHALL be stored, and the text SHALL name both headers, no value, and the read tag `read`

#### Scenario: Creating without a document

- **WHEN** an agent calls `api_save` with a name the caller has no API of and no `specUrl`, `document` or `uploadDocument`
- **THEN** the result SHALL be a tool error saying to give the document's URL or the document, and nothing SHALL be stored

#### Scenario: Updating keeps the key

- **WHEN** an agent calls `api_save` on the existing `playbook` with only a new description
- **THEN** its key and document SHALL be unchanged

#### Scenario: Deleting a shared API

- **WHEN** an agent calls `api_delete` with `infra/metricas`
- **THEN** the result SHALL be a tool error saying the caller has no such API, and nothing SHALL be deleted

### Requirement: Upload tickets

A ticket SHALL be unguessable, last 5 minutes, work once, and be bound to its user and to what it was asked for: a call (API, operation and parameters), a document to save (the `api_save` fields) or a document to download (the API). A ticket SHALL NOT serve any other of those. A user SHALL hold at most 20 pending tickets; asking for another SHALL drop the oldest. The ticket SHALL travel in the `x-upload-ticket` header and SHALL NOT be logged.

#### Scenario: Used twice

- **WHEN** a ticket is sent a second time, whatever happened the first
- **THEN** the answer SHALL be `401` and nothing SHALL be sent to the API

### Requirement: Uploading a body

`POST` or `PUT` on `/mcp/upload` with a valid ticket of a call SHALL send the received bytes unchanged, with their `content-type`, to the request `api_call` would build for the ticket, with the operation's method and the API's credential. No other header of the upload SHALL be forwarded. It SHALL resolve the API again and apply the checks again. The response SHALL be `200` with the API's response as `api_call` writes it, masked, whatever the API's status. The request SHALL follow no redirect, have a 4-minute budget, and record the API's last use.

It SHALL refuse, sending nothing to the API: without a valid ticket (`401`); when a check no longer passes (`403`); without a body or a `content-type` (`400`); when the operation declares request media types and the `content-type` matches none (`415`); when the body is over 100 MB (`413`). A failure to reach the API SHALL answer `502` with its masked reason.

#### Scenario: Uploading a PDF

- **WHEN** the agent runs the command with its file
- **THEN** the API SHALL receive the multipart body byte for byte with its key, and the agent SHALL read the response with the key masked

#### Scenario: Writing turned off in between

- **WHEN** the owner turns writing off after the ticket was issued
- **THEN** the upload SHALL answer `403` and send nothing
