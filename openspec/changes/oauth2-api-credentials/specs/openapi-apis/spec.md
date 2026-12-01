## MODIFIED Requirements

### Requirement: Credential

An API's credential SHALL have a `kind`, one of:

- `bearer`: a non-empty `token`, sent as `Authorization: Bearer <token>`;
- `header`: a `headerName` and a non-empty `value`, sent as that header;
- `query`: a `paramName` and a non-empty `value`, sent as that query parameter;
- `basic`: a `username` of 1 to 256 characters without `:` and a non-empty `password`, sent as `Authorization: Basic` with the Base64 of `<username>:<password>`;
- `custom`: 1 to 10 `parts`, each with a `location` (`header` or `query`), a `name` and a non-empty `value`, every one of them sent in its place. Two parts SHALL NOT share a location and name, header names compared ignoring case;
- `oauth2`: an OAuth2 client credentials grant, with an absolute http(s) `tokenUrl`, a `clientId` of 1 to 256 characters, a non-empty `clientSecret`, an optional `scope` (space-separated scope tokens, null for the server's default) and a `clientAuth`, `body` (the default: the client id and secret in the token request's form) or `basic` (in `Authorization: Basic`, each form-encoded first). Its calls carry the access token the platform asks for (`openapi-calls`, "OAuth2 access tokens") as `Authorization: Bearer`.

A token, value, password or client secret SHALL be at most 8192 characters. A header name (`headerName`, or a `custom` part's name in `header`) SHALL be an HTTP token of 1 to 64 characters and SHALL NOT be `host`, `connection`, `content-length`, `content-type`, `transfer-encoding`, `upgrade`, `te`, `trailer`, `keep-alive`, `proxy-authorization`, `proxy-connection` or `cookie` (in any case). A parameter name (`paramName`, or a `custom` part's name in `query`) SHALL be 1 to 64 characters with no whitespace, `&`, `=` or `#`. An invalid credential SHALL be refused with a validation error in Spanish naming the field, and nothing SHALL be stored.

The token, value, password, every part's value and the client secret SHALL be stored encrypted with an authenticated cipher under the secrets' key (`SECRETS_ENCRYPTION_KEY`), bound to the credential's id and its API's owner, and SHALL NOT be stored in plain text. No procedure, page, log line, error message or MCP tool SHALL return or write them; what is shown of a credential SHALL be its kind and its header name, parameter name, username, for `custom` each part's location and name, or for `oauth2` its client id, token URL, scope and client authentication. An `oauth2` credential's access tokens SHALL be treated like its client secret. They SHALL be decrypted only to send a request of its API or to download its API's document. When they can't be decrypted (the key changed or the data is corrupt), the API SHALL stay listed and editable, its status SHALL be `credential-unreadable`, and it SHALL NOT be callable until its credential is saved again.

Editing an API SHALL keep its credential when the edit leaves it out, remove it when the edit sets it to null, and otherwise replace the parts the edit writes and keep the stored token, value or password when the edit leaves it out. For `custom`, the edit SHALL give the whole list of parts; a part that leaves its value out SHALL keep the stored value of the part with the same location and name, and SHALL be refused when there is none. A new credential, a changed kind or an unreadable stored one SHALL need all of its parts. An `oauth2` edit that leaves the client secret out SHALL keep the stored one only when its token URL stays the stored one; with a new token URL it SHALL be refused with `BAD_REQUEST`, saying in Spanish to write the client secret again, and nothing SHALL be stored, so the stored secret is never sent to another address.

#### Scenario: Header credential

- **WHEN** a user creates the API `grafana` with a `header` credential named `X-Api-Key` and a value
- **THEN** the credential SHALL be stored with that kind and header name, and the value encrypted

#### Scenario: Key and secret in two headers

- **WHEN** a user creates the API `komodo` with a `custom` credential of two parts, `X-Api-Key` and `X-Api-Secret` in `header`, each with its value
- **THEN** the credential SHALL be stored with both locations and names, and both values encrypted

#### Scenario: Forbidden header

- **WHEN** a user creates an API whose `header` credential, or a `custom` part in `header`, is named `Host`
- **THEN** the request SHALL fail with a validation error naming the header, and nothing SHALL be stored

#### Scenario: Repeated part

- **WHEN** a user creates an API whose `custom` credential has the headers `X-Api-Key` and `x-api-key`
- **THEN** the request SHALL fail with a validation error, and nothing SHALL be stored

#### Scenario: Keep the key on edit

- **WHEN** the owner of `grafana` changes only its header name to `X-Token`
- **THEN** the stored value SHALL be kept and sent in `X-Token`

#### Scenario: Adding a part keeps the others

- **WHEN** the owner of `komodo` saves its parts `X-Api-Key` and `X-Api-Secret` without values plus a new part `X-Org` with a value
- **THEN** the stored values of `X-Api-Key` and `X-Api-Secret` SHALL be kept and `X-Org` SHALL be added

#### Scenario: Removing the credential

- **WHEN** the owner edits `grafana` with the credential set to null
- **THEN** its credential SHALL be deleted and its calls SHALL carry none

#### Scenario: Key replaced

- **WHEN** `SECRETS_ENCRYPTION_KEY` is changed after `grafana` was saved and the user lists their APIs
- **THEN** `grafana` SHALL be listed as `credential-unreadable`, and saving its value again SHALL make it usable

#### Scenario: OAuth2 client

- **WHEN** a user creates the API `keycloak` with an `oauth2` credential, its token URL, client id `colofon` and client secret, without scope or client authentication
- **THEN** the credential SHALL be stored with the token URL, the client id, no scope and `body`, the client secret encrypted, and the list SHALL show the client id and token URL but never the secret

#### Scenario: New token URL without the secret

- **WHEN** the owner (or their agent through `api_save`) edits `keycloak`'s `oauth2` credential with another token URL and no client secret
- **THEN** the edit SHALL fail with `BAD_REQUEST` and nothing SHALL be stored

#### Scenario: Same token URL keeps the secret

- **WHEN** the owner of `keycloak` changes only its scope
- **THEN** the stored client secret SHALL be kept
