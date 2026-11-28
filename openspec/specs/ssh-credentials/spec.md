# ssh-credentials Specification

## Purpose
Lets each user save the credentials their agent logs in to SSH servers with, a username plus a password or a private key, encrypted at rest and never shown again, and share them with their organizations so members can use them on their own servers without seeing them.

## Requirements

### Requirement: Credential shape

An SSH credential SHALL belong to exactly one user and SHALL have:

- a `name` of 1 to 40 characters matching `^[a-z0-9][a-z0-9-]*$`, unique among that user's SSH credentials;
- an optional `description` of up to 500 characters;
- a `username` of 1 to 64 characters with no whitespace or control characters;
- a `kind`, `password` or `key`;
- for `password`, a non-empty `password` of up to 1024 characters;
- for `key`, a `privateKey` in OpenSSH or PEM format of up to 16384 characters, and an optional `passphrase` of up to 1024 characters. A private key that can't be parsed, or an encrypted one whose passphrase is missing or wrong, SHALL be refused with a validation error in Spanish saying so, and nothing SHALL be stored.

Deleting a user SHALL delete their SSH credentials.

#### Scenario: Password credential

- **WHEN** a user creates the credential `deploy` with kind `password`, username `deploy` and a password
- **THEN** it SHALL be stored with that name, username and kind, and the password encrypted

#### Scenario: Encrypted key without passphrase

- **WHEN** a user creates a `key` credential whose private key is encrypted and gives no passphrase
- **THEN** the request SHALL fail with a validation error saying the key needs its passphrase, and nothing SHALL be stored

#### Scenario: Duplicate name

- **WHEN** a user who already has the credential `deploy` creates another named `deploy`
- **THEN** the request SHALL fail with `CONFLICT`, and another user SHALL still be able to create their own `deploy`

### Requirement: Secret parts are encrypted and never returned

The password, private key and passphrase SHALL be stored encrypted with an authenticated cipher under the secrets' key (`SECRETS_ENCRYPTION_KEY`), bound to the credential's id and owner, and SHALL NOT be stored in plain text. No procedure, page, log line, error message or MCP tool SHALL return or write them. A credential's listed data SHALL be its name, description, username, kind, whether a key credential has a passphrase, the public key's fingerprint for a `key` credential, its dates and the organizations it is shared with. They SHALL be decrypted only to open an SSH connection.

When the stored parts can't be decrypted (the key changed or the data is corrupt), the credential SHALL stay listed and editable, marked as unreadable, and every server using it SHALL fail to connect with a message saying its credential must be saved again.

#### Scenario: Listing hides the secrets

- **WHEN** a user lists their SSH credentials
- **THEN** each SHALL show its name, username and kind, and none SHALL hold a password, private key or passphrase

#### Scenario: Key replaced

- **WHEN** `SECRETS_ENCRYPTION_KEY` is changed after `deploy` was saved and the user lists their credentials
- **THEN** `deploy` SHALL be listed as unreadable, and saving its password again SHALL make it usable

### Requirement: Managing one's own credentials

The backend SHALL offer `v1.sshCredential.list`, `create`, `update`, `delete` and `share` to every signed-in user, whatever their role. All but `list` SHALL act only on the caller's own credentials: any other credential, shared with the caller or not, and for an admin too, SHALL be answered `NOT_FOUND`.

`update` SHALL change any of the name, description, username and secret parts. Leaving the secret parts out SHALL keep the stored ones; changing the kind SHALL require the new kind's secret parts. `delete` SHALL answer `CONFLICT`, deleting nothing, while any of the owner's own servers uses the credential, and the message SHALL say how many. Other users' servers that use it through a share SHALL NOT block the deletion: they SHALL be left without a credential, unusable until their owner picks another one.

`list` SHALL return the caller's own credentials and, separately, the credentials shared with the caller (`Sharing credentials`), each with its organization (id, name, slug) and its owner's name; one shared through several organizations SHALL be listed once per organization.

`create`, `update`, `delete` and `share` SHALL only accept a session created by signing in: a request with an API key SHALL fail with a forbidden error saying in Spanish that SSH credentials are managed from the web. `list` SHALL also accept an API key. Requests without a session SHALL answer `UNAUTHORIZED`.

While `SECRETS_ENCRYPTION_KEY` is unset, `list` SHALL answer `enabled: false` with no credentials and every other procedure SHALL fail with the service-unavailable error of the secrets.

#### Scenario: Keep the password on edit

- **WHEN** the owner of `deploy` changes only its description
- **THEN** its password SHALL be unchanged

#### Scenario: Credential in use

- **WHEN** a user deletes `deploy` while two of their servers use it
- **THEN** the request SHALL answer `CONFLICT` saying two servers use it, and `deploy` SHALL remain

#### Scenario: Only a member's server uses it

- **WHEN** `ana` deletes her shared `deploy`, which only `luis`'s server `web-1` uses
- **THEN** `deploy` SHALL be deleted and `web-1` SHALL be listed without a credential

#### Scenario: API key can't change a credential

- **WHEN** a request authenticated with an API key calls `v1.sshCredential.update`
- **THEN** it SHALL fail with a forbidden error and the credential SHALL be unchanged

### Requirement: Sharing credentials

The owner of a credential SHALL set the organizations it is shared with, as a whole list that replaces the previous one, choosing only among the organizations they are a member of, as `secret-sharing` does for secrets: an organization the owner isn't in, or an unknown one, SHALL answer `NOT_FOUND` and change nothing, and among the credentials shared with one organization no two SHALL have the same name (`CONFLICT` naming the organization).

A member of an organization a credential is shared with SHALL see it in their list with its listed data (never a secret part) and SHALL be able to pick it as the credential of their own servers. A member SHALL NOT edit, delete or change the sharing of it.

A share SHALL end when the owner removes it, when the owner's membership of that organization ends, when the organization is deleted, or when the credential or its owner is deleted. When a share ends, a member's server that used the credential through it SHALL keep pointing at it but SHALL be unusable, marked as having its credential unavailable, until the credential is available to that member again or the member picks another one.

#### Scenario: A member uses a shared credential

- **WHEN** `ana` shares her credential `deploy` with `equipo-docs` and `luis`, a member, creates a server that logs in with it
- **THEN** the server SHALL be created, and `luis` SHALL NOT be able to read `deploy`'s password

#### Scenario: A credential not shared

- **WHEN** `luis` creates a server with the id of `ana`'s credential `deploy`, not shared with any of his organizations
- **THEN** the request SHALL answer `NOT_FOUND` and nothing SHALL be stored

#### Scenario: Sharing ends

- **WHEN** `ana` stops sharing `deploy` with `equipo-docs`, which `luis`'s server `web-1` logs in with
- **THEN** `web-1` SHALL be listed with its credential unavailable, and `ssh` on it SHALL fail without connecting

### Requirement: Credentials tab

`/me/ssh` SHALL have a credentials tab listing the user's credentials with their name, description, username, kind, the organizations each is shared with, the servers that use it and a mark on the unreadable ones. It SHALL offer to create one (name, description, username, kind, then a password input, or a private key text area and a passphrase input), to edit one with empty secret inputs that keep the stored parts when left empty, to change its sharing with the same control as the secrets, and to delete one after a confirmation. Below, it SHALL list the credentials shared with the user, read-only, with their organization and owner. No page SHALL fill a secret input with a stored value. All text SHALL be in Spanish.

#### Scenario: Editing without retyping

- **WHEN** the user opens the editor of `deploy`, changes only its username and saves
- **THEN** its password SHALL be unchanged, and the password input SHALL have been empty

#### Scenario: Shared list is read-only

- **WHEN** `luis` opens the credentials tab
- **THEN** `ana`'s `deploy` SHALL be listed among those shared with him, with `equipo-docs` and `ana`, and with no action to edit, delete or share it
