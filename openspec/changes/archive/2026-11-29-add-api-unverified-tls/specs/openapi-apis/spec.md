## ADDED Requirements

### Requirement: Unverified certificates

An API SHALL have `allowSelfSigned`, `false` unless set, taken by `v1.openApi.create` and `update`, returned by `list` and set on `/me/apis` with a warning that the key could then be intercepted. While it is true, the TLS certificate SHALL NOT be verified for the API's calls and for the download of its document from the spec URL's origin; a redirect to another origin SHALL be verified. While it is false, a certificate that can't be verified SHALL fail the request. The option SHALL NOT affect other APIs or the `request` tool.

#### Scenario: A self-signed service

- **WHEN** a user creates an API with `allowSelfSigned` whose spec URL serves a self-signed certificate
- **THEN** its document SHALL be downloaded and its calls SHALL be sent

#### Scenario: Off by default

- **WHEN** a user creates the same API without it
- **THEN** the save SHALL be refused saying the document couldn't be downloaded
