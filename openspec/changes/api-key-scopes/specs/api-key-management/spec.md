## MODIFIED Requirements

### Requirement: Create an API key

The system SHALL allow any user signed in from the browser, whatever their role, to create an API key through the `v1.apiKey.create` procedure. Every `v1.apiKey` procedure SHALL refuse a request with an `x-api-key` header as `FORBIDDEN`, so a key can't manage keys. The request MAY specify a `name` and an `expiresIn` value in seconds, or `null` for a key that never expires; when omitted they SHALL default to `"API Key"` and 30 days. The request MAY also specify the key's scope (organizations, personal flag and permissions, as `api-key-scopes` defines it); when omitted the key SHALL be unlimited. The created key SHALL belong to the requesting user, use the `default` configuration, have no per-key rate limit (`rateLimitEnabled: false`), and be returned with HTTP status 201 together with its scope. Date fields in the response (`expiresAt`, `createdAt`, `updatedAt`, `lastRefillAt`, `lastRequest`) SHALL be serialized as ISO strings or null.

#### Scenario: User creates a key with defaults

- **WHEN** an authenticated user calls `v1.apiKey.create` without input
- **THEN** the system SHALL return a new unlimited API key named `"API Key"` whose `referenceId` is the user's id, whose expiry is 30 days out and whose `rateLimitEnabled` is `false`

#### Scenario: Key used many times in a day

- **WHEN** an API key created through `v1.apiKey.create` authenticates more than 10 requests within 24 hours
- **THEN** every request SHALL still resolve to the key owner's session

#### Scenario: User customizes the key

- **WHEN** an authenticated user calls `v1.apiKey.create` with a `name` and `expiresIn`
- **THEN** the created key SHALL use the provided name and expire after the requested number of seconds

#### Scenario: Key that never expires

- **WHEN** an authenticated user calls `v1.apiKey.create` with `expiresIn: null`
- **THEN** the created key SHALL have no expiry

#### Scenario: User creates a limited key

- **WHEN** an authenticated user calls `v1.apiKey.create` with a scope limited to one of their organizations and the `notices:read` permission
- **THEN** the created key SHALL have that scope and the response SHALL return it

#### Scenario: Unauthenticated create attempt

- **WHEN** a request without a valid session calls `v1.apiKey.create`
- **THEN** the system SHALL reject it as `UNAUTHORIZED`

### Requirement: Manage owned API keys

The system SHALL allow any authenticated user to call `v1.apiKey.list`, `v1.apiKey.search`, `v1.apiKey.update`, and `v1.apiKey.delete`. Each operation SHALL act only on API keys owned by the requesting user; no user, administrators included, SHALL list, search, rename, change the scope of or revoke another user's keys through them. `v1.apiKey.list` SHALL return each key's scope. `v1.apiKey.update` SHALL take the key's id and, optionally, a new name, trimmed, of 1 to 32 characters, and a new scope; it SHALL change only what it is given, never the key's value or expiry, and SHALL return the key as `v1.apiKey.list` lists it.

#### Scenario: User lists or searches owned keys

- **WHEN** an authenticated user calls `v1.apiKey.list` or `v1.apiKey.search`
- **THEN** the system SHALL return only API keys owned by that user, and `v1.apiKey.list` SHALL include each one's scope

#### Scenario: User renames an owned key

- **WHEN** an authenticated user calls `v1.apiKey.update` with the id of one of their keys and the name `Claude Code`
- **THEN** the system SHALL store the new name, keep the key's value, expiry and scope, and return the key with the name `Claude Code`

#### Scenario: User changes an owned key's scope

- **WHEN** an authenticated user calls `v1.apiKey.update` with the id of one of their keys and a scope without `ssh:run`
- **THEN** the system SHALL store the new scope, keep the key's name, value and expiry, and the next request with the key SHALL NOT reach the SSH tools

#### Scenario: User renames another user's key

- **WHEN** an authenticated user calls `v1.apiKey.update` with the id of a key owned by another user
- **THEN** the system SHALL reject the request as `NOT_FOUND` and leave the key unchanged

#### Scenario: Empty name

- **WHEN** an authenticated user calls `v1.apiKey.update` with a name made only of spaces
- **THEN** the system SHALL reject the request as `BAD_REQUEST`

#### Scenario: User deletes an owned key

- **WHEN** an authenticated user calls `v1.apiKey.delete` for one of their API keys
- **THEN** the system SHALL revoke that key and report the operation result

#### Scenario: Anonymous caller attempts API-key management

- **WHEN** a request without a valid session calls `v1.apiKey.list`, `v1.apiKey.search`, `v1.apiKey.update`, or `v1.apiKey.delete`
- **THEN** the system SHALL reject the request as `UNAUTHORIZED`

#### Scenario: A key tries to create another

- **WHEN** a request with a valid `x-api-key` calls `v1.apiKey.create`
- **THEN** the system SHALL reject it as `FORBIDDEN` and create nothing
