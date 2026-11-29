## ADDED Requirements

### Requirement: Stored documents

`v1.openApi.create` and `update` SHALL take a `document`: the text of an OpenAPI 3.0, 3.1 or Swagger 2.0 document, JSON or YAML, of at most 10 MB. It SHALL be read as a downloaded one is (`Downloading the document`), kept as written besides, and nothing SHALL be downloaded. A create SHALL take exactly one of `document` and `specUrl`, and an update at most one. On an update, a `document` SHALL replace the stored one or the API's `specUrl`, and a `specUrl` SHALL replace the stored document. A new document SHALL drop the read tags it no longer has.

A text that is not such a document, is over 10 MB or leaves the API without an effective base URL SHALL be refused with `BAD_REQUEST` and a message in Spanish saying why, storing nothing.

#### Scenario: A hand-written document

- **WHEN** a user creates the API `tiempo` with a `document` declaring the server `https://api.tiempo.example/v2`
- **THEN** `tiempo` SHALL be stored with no spec URL, with that base URL and the document's operations, and no request SHALL be sent anywhere

#### Scenario: Relative server

- **WHEN** a user creates an API with a `document` whose only server is `/api/v2` and no `baseUrl`
- **THEN** the save SHALL be refused with `BAD_REQUEST` asking for the base URL

#### Scenario: Moving from a URL

- **WHEN** the owner of an API registered from a URL updates it with a `document`
- **THEN** the API SHALL keep its key and shares, have no spec URL and list the new document's operations

### Requirement: Reading a stored document

`v1.openApi.document` SHALL return to its owner the text of an API's stored document, exactly as written except for the characters the database can't hold. It SHALL fail with `CONFLICT` for an API with a spec URL, and with `NOT_FOUND` for any API that is not the caller's own, shared with them or not.

#### Scenario: A member asks for the document

- **WHEN** a member of an organization an API is shared with asks for its document
- **THEN** the request SHALL answer `NOT_FOUND`

## MODIFIED Requirements

### Requirement: API shape

An API SHALL belong to exactly one user and SHALL have:

- a `name` of 1 to 40 characters matching `^[a-z0-9][a-z0-9-]*$`, unique among that user's APIs;
- an optional `description` of up to 500 characters, telling an agent what the API is for;
- exactly one source of its OpenAPI document: a `specUrl` (its absolute `http` or `https` URL) or a document stored on the platform (`Stored documents`);
- an optional `baseUrl`: an absolute `http` or `https` URL without query or fragment that calls go to, overriding the document's servers;
- an optional `credential` of its own (`Credential`), at most one per API and never shared with another API;
- `allowWrite`, `false` unless set;
- `readTags`: at most 20 distinct tags of its document whose operations count as reading whatever their method, empty unless set. A save whose `readTags` holds a tag no operation of the API's document has SHALL be refused with `BAD_REQUEST` naming it, storing nothing.

Private and loopback addresses and internal host names SHALL be accepted in both URLs. Deleting a user SHALL delete their APIs. Deleting an API SHALL delete its credential and its shares.

#### Scenario: A public API

- **WHEN** a user creates the API `tiempo` with a spec URL, no credential and no base URL, and the document declares the server `https://api.tiempo.example/v2`
- **THEN** `tiempo` SHALL be stored without a credential, with `allowWrite` false, no read tags and `https://api.tiempo.example/v2` as its effective base URL

#### Scenario: Reads that are POST

- **WHEN** a user saves the API `komodo` with read tags `["read"]` and its document tags its `POST /read/...` operations `read`
- **THEN** `komodo` SHALL be stored with that read tag

#### Scenario: Unknown read tag

- **WHEN** a user saves an API with read tags `["lectura"]` and no operation of its document has that tag
- **THEN** the save SHALL be refused with `BAD_REQUEST` naming `lectura`, and nothing SHALL be stored

### Requirement: Downloading the document

The platform SHALL download the document of an API with a `specUrl` when the API is created, when its `specUrl` changes (or is first given), and when its owner asks to refresh it (`v1.openApi.refresh`). A refresh of an API whose document is stored on the platform SHALL fail with `CONFLICT`, saying in Spanish to edit the document. The download SHALL give up after 30 seconds and SHALL refuse a document over 10 MB. It SHALL send the API's credential only when the API has one and the `specUrl`'s origin equals its effective base URL's origin, known before reading the document; it SHALL then follow no redirects. Without the credential it SHALL follow at most five redirects.

The document SHALL be JSON or YAML, or an HTML page that holds it in a `<script type="application/json">` block (as Scalar's reference pages do): the first such block whose content is an OpenAPI or Swagger document SHALL be read. The document SHALL be an OpenAPI 3.0 or 3.1 document or a Swagger 2.0 document, which the platform SHALL upgrade to OpenAPI 3. References inside the document (`$ref` to `#/...`) SHALL be resolved, circular ones included; references to other files or URLs SHALL NOT be followed and SHALL be shown as unresolved.

On creation or a `specUrl` change, a download that fails or a document that can't be read SHALL refuse the save with `BAD_REQUEST` and a message in Spanish saying why (unreachable, status, too large, not OpenAPI, unsupported version), storing nothing. On a refresh, a failure SHALL keep the stored document and record the error and its time, shown with the API. A refresh whose new document no longer has one of the API's read tags SHALL drop that tag.

The API's effective base URL SHALL be its `baseUrl` when set, else the document's first server, resolved against the `specUrl` when relative and with its variables replaced by their defaults (a stored document's relative server resolves to nothing). A save that leaves an API without an effective base URL SHALL be refused with `BAD_REQUEST` saying to set the base URL.

#### Scenario: Swagger 2.0

- **WHEN** a user creates an API whose document is Swagger 2.0 with `host`, `basePath` and `schemes`
- **THEN** the API SHALL be stored, its operations SHALL be listed, and its effective base URL SHALL come from those three fields

#### Scenario: Document inside a reference page

- **WHEN** the `specUrl` answers an HTML page with `<script id="api-reference" type="application/json">` holding an OpenAPI 3.1 document
- **THEN** the API SHALL be stored with that document and its operations

#### Scenario: Not an OpenAPI document

- **WHEN** the `specUrl` answers an HTML page with no `<script type="application/json">` block holding an OpenAPI or Swagger document
- **THEN** the save SHALL be refused with `BAD_REQUEST` saying the address doesn't hold an OpenAPI document, and nothing SHALL be stored

#### Scenario: Refresh fails

- **WHEN** the owner refreshes `tiempo` and its `specUrl` answers `503`
- **THEN** `tiempo` SHALL keep its previous operations, and its listing SHALL show that the last refresh failed with status 503 and when

#### Scenario: Document behind the credential

- **WHEN** an API has a credential, its base URL is `https://grafana.acme.lan/api` and its `specUrl` is `https://grafana.acme.lan/public/openapi3.json`
- **THEN** the download SHALL carry the credential, and a download from another origin SHALL NOT

### Requirement: Managing one's own APIs

The backend SHALL offer `v1.openApi.list`, `create`, `update`, `delete`, `refresh`, `operations`, `document` and `share` to every signed-in user, whatever their role. `create`, `update`, `delete`, `refresh`, `document` and `share` SHALL act only on the caller's own APIs: any other API, shared with the caller or not, and for an admin too, SHALL be answered `NOT_FOUND`.

`list` SHALL return the caller's own APIs, each with its name, description, spec URL (null for a stored document), base URL and effective base URL, the document's title and version, its operation count, when it was downloaded and the last refresh error, whether it has a credential and where it goes (kind and header name, parameter name, username or each `custom` part's location and name, never a secret part), `allowWrite`, its read tags, its status (`usable` or `credential-unreadable`), the organizations it is shared with and its last use; and, separately, the APIs shared with the caller (`Sharing APIs`), once per organization they come through, with the same data except the spec URL and where the credential goes, plus the organization (id, name, slug), the owner's name and the address to give the agent. `operations` SHALL return the operations of one API the caller can use, with their id, method, path, summary, tags, whether deprecated and whether they count as reading (a `GET`, `HEAD` or `OPTIONS`, or an operation with one of the API's read tags).

`create`, `update`, `delete`, `refresh` and `share` SHALL only accept a session created by signing in: a request with an API key SHALL fail with a forbidden error saying in Spanish that APIs are managed from the web. `list`, `operations` and `document` SHALL also accept an API key. Requests without a session SHALL answer `UNAUTHORIZED`.

#### Scenario: Another user's API

- **WHEN** a user deletes the id of an API owned by someone else
- **THEN** the request SHALL answer `NOT_FOUND` and the API SHALL remain

#### Scenario: API key can't add an API

- **WHEN** a request authenticated with an API key calls `v1.openApi.create`
- **THEN** it SHALL fail with a forbidden error and nothing SHALL be stored

#### Scenario: Operations that read

- **WHEN** the user asks for the operations of `komodo`, whose read tags are `["read"]`
- **THEN** `POST /read/ListServers` SHALL be marked as reading and `POST /execute/Deploy` SHALL NOT

### Requirement: APIs page

The profile SHALL have a section "APIs" at `/me/apis`, listed in the profile's navigation and in the surface search for every signed-in user. All text SHALL be in Spanish.

The page SHALL list the user's APIs with their name (the description under it), status, base URL, the organizations each is shared with and operation count, the rest being in the form. It SHALL offer to create one and edit one in one form: name, description, where the document comes from ("URL" or "Documento propio"), its spec URL or its text (pasted, typed or loaded from a file, and on edit showing the stored text), base URL, how the key is sent (no authentication, or one of the kinds, with its header name, parameter name or username and its token, value or password; for "Varias cabeceras y parámetros" a list of parts, each with its location, name and value, that rows can be added to and removed from), whether writing is allowed, the read tags (on edit, offering its document's tags to pick) and its sharing. On edit every token, value, password and part value input SHALL start empty and keep the stored one when left empty. The form SHALL show the refusal message of a failed save next to it. The page SHALL also offer to refresh the document of an API with a spec URL, to see its operations in a sheet, grouped by tag as reference viewers show them (an operation with several tags under each, those without one last), each with its method in its own color, filterable by text, with those that count as reading marked, and to delete one after a confirmation. Below, it SHALL list the APIs shared with the user, read-only, with the address to give the agent (the description under it), status, base URL, organization, owner and operation count, and their operations. No page SHALL fill a secret input with a stored value, and there SHALL be no separate list of credentials.

#### Scenario: Creating an API with its key

- **WHEN** the user fills in name `grafana`, a spec URL, picks "Cabecera" with `X-Api-Key` and its key, and saves
- **THEN** `grafana` SHALL be listed as usable with its description and its operation count

#### Scenario: Key in two headers

- **WHEN** the user picks "Varias cabeceras y parámetros", adds the headers `X-Api-Key` and `X-Api-Secret` with their values and saves
- **THEN** the API SHALL be stored with both headers, and reopening its form SHALL show both header names with empty values

#### Scenario: Editing without retyping

- **WHEN** the user opens `grafana`'s form, changes only its description and saves
- **THEN** its key SHALL be unchanged, and the key input SHALL have been empty

#### Scenario: Seeing the operations

- **WHEN** the user opens the operations of `grafana` and types `dashboard`
- **THEN** the sheet SHALL show only the operations whose id, path, summary or tags hold `dashboard`, in their tags' groups, opened

#### Scenario: Operations by tag

- **WHEN** the user opens the operations of `komodo`, whose operations are tagged `read`, `write` and `execute`
- **THEN** the sheet SHALL show one group per tag with its operation count

#### Scenario: Pasting a document

- **WHEN** the user picks "Documento propio", pastes a valid OpenAPI document with an absolute server and saves
- **THEN** the API SHALL be listed with its operation count, and its actions SHALL NOT offer to refresh the document

#### Scenario: Editing the stored text

- **WHEN** the user opens the form of that API, adds an operation to the text and saves
- **THEN** the API's operations SHALL include it, and its key SHALL be unchanged
