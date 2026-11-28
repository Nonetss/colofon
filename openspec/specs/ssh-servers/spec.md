# ssh-servers Specification

## Purpose
Lets each user define the SSH servers their agent may run commands on, each with its host, port, the host key it must present and the credential it logs in with, and gather them in groups shared with their organizations, so members' agents can use every server of a group, credential included, without seeing it.

## Requirements

### Requirement: Server shape

An SSH server SHALL belong to exactly one user and SHALL have:

- a `name` of 1 to 40 characters matching `^[a-z0-9][a-z0-9-]*$`, unique among that user's SSH servers;
- an optional `description` of up to 500 characters, telling an agent what the machine is for;
- a `host`: a host name, an IPv4 address or an IPv6 address, lowercase, with no scheme, user, port or path. Private and loopback addresses and internal host names SHALL be accepted;
- a `port` from 1 to 65535, 22 unless set;
- a `hostKey`: the SHA-256 fingerprint of the server's public host key (`SHA256:` followed by unpadded Base64, as OpenSSH prints it), and its algorithm when it was read from the server rather than typed;
- a `credentialId`: one of the owner's own SSH credentials or one shared with the owner through an organization (`ssh-credentials`). Naming any other credential SHALL answer `NOT_FOUND`.

Deleting a user SHALL delete their SSH servers.

#### Scenario: A server with a shared credential

- **WHEN** `luis` creates the server `web-1` with host `10.0.0.12`, no port, a host key and `ana`'s `deploy` shared with him through `equipo-docs`
- **THEN** `web-1` SHALL be stored with port 22, that host key and `deploy` as its credential

#### Scenario: Host with a port

- **WHEN** a user creates a server with host `web-1.acme.lan:2222`
- **THEN** the request SHALL fail with a validation error saying the port goes in its own field

### Requirement: Host key

Every connection to a server SHALL check that the key the server presents has the stored fingerprint, and SHALL be closed before authenticating when it doesn't, with an error saying in Spanish that the server's key doesn't match the saved one and that its owner must check it. No connection SHALL ever be made with a host key left unchecked.

`v1.sshServer.scanHostKey` SHALL take a host and port, connect without authenticating, and return the algorithm and fingerprint of the key the server presents, so the owner can confirm it before saving; it SHALL time out after 10 seconds with an error saying the server couldn't be reached. The fingerprint SHALL also be accepted typed or pasted by the owner.

#### Scenario: Key changed

- **WHEN** the machine behind `web-1` is reinstalled with a new host key and an agent calls `ssh` on it
- **THEN** the result SHALL be a tool error saying the server's key doesn't match, and no credential SHALL have been sent

#### Scenario: Reading the key before saving

- **WHEN** the owner fills in host `10.0.0.12` and asks for its key
- **THEN** the form SHALL show the algorithm and fingerprint the server presented, to confirm before saving

### Requirement: Managing one's own servers

The backend SHALL offer `v1.sshServer.list`, `create`, `update`, `delete`, `scanHostKey` and `usage` to every signed-in user, whatever their role. `create`, `update` and `delete` SHALL act only on the caller's own servers: any other server, shared with the caller or not, and for an admin too, SHALL be answered `NOT_FOUND`. Changing the host or port SHALL require the host key again. Deleting a server SHALL take it out of its groups and leave its usage log.

`list` SHALL return the caller's own servers, each with its name, description, host, port, host key, its credential's name and username (never a secret part), whether the server is usable (or why not: credential unavailable, credential unreadable, no credential), the caller's groups it belongs to and its last use; and, separately, the servers shared with the caller (`Sharing groups`), once per organization and group they come through, with their name, description, host, port, host key, username, whether usable, the organization (id, name, slug), the group's name, the owner's name and the address to give the agent, and without the credential's name.

`create`, `update`, `delete`, `scanHostKey` and `usage` SHALL only accept a session created by signing in: a request with an API key SHALL fail with a forbidden error saying in Spanish that SSH servers are managed from the web or from the MCP. `list` SHALL also accept an API key. An agent manages the caller's own servers and groups through the MCP tools instead (`ssh-commands`), never their sharing. Requests without a session SHALL answer `UNAUTHORIZED`.

While `SECRETS_ENCRYPTION_KEY` is unset, `list` SHALL answer `enabled: false` with no servers and every other procedure SHALL fail with the service-unavailable error of the secrets.

#### Scenario: Another user's server

- **WHEN** a user deletes the id of a server owned by someone else
- **THEN** the request SHALL answer `NOT_FOUND` and the server SHALL remain

#### Scenario: API key can't add a server through the API

- **WHEN** a request authenticated with an API key calls `v1.sshServer.create` over RPC or REST
- **THEN** it SHALL fail with a forbidden error and nothing SHALL be stored

### Requirement: Server groups

A user SHALL be able to gather their own servers in groups. A group SHALL belong to exactly one user and SHALL have a `name` of 1 to 40 characters matching `^[a-z0-9][a-z0-9-]*$`, unique among that user's groups, an optional `description` of up to 500 characters, and a set of the owner's own servers, possibly empty. A server MAY be in several groups. A group SHALL NOT hold another user's server, a shared one included: naming one SHALL answer `NOT_FOUND`.

The backend SHALL offer `v1.sshGroup.list`, `create`, `update`, `delete` and `share` to every signed-in user. `update` SHALL take the servers as a whole list that replaces the previous one. Deleting a group SHALL NOT delete its servers. `list` SHALL return the caller's groups with their servers (id and name), and the organizations each is shared with. `create`, `update`, `delete` and `share` SHALL act only on the caller's own groups (`NOT_FOUND` otherwise) and SHALL only accept a session created by signing in, with the forbidden error of the servers for an API key; `list` SHALL also accept an API key. While `SECRETS_ENCRYPTION_KEY` is unset they SHALL behave as the servers' procedures do. Deleting a user SHALL delete their groups.

#### Scenario: A group of two servers

- **WHEN** `luis` creates the group `produccion` with his servers `web-1` and `db-1`
- **THEN** the group SHALL hold exactly `web-1` and `db-1`

#### Scenario: Another user's server in a group

- **WHEN** `luis` puts the id of `ana`'s server in his group
- **THEN** the request SHALL answer `NOT_FOUND` and the group SHALL be unchanged

### Requirement: Sharing groups

Servers SHALL be shared only through groups: a server on its own SHALL NOT be shared. The owner of a group SHALL set the organizations it is shared with, with the same rules as the secrets (`secret-sharing`): a whole list among the organizations the owner belongs to, `NOT_FOUND` for any other, and names unique among the groups shared with one organization (`CONFLICT` naming it, also when renaming a shared group). A share SHALL end in the same cases as a secret's.

Every member of an organization a group is shared with SHALL see the group's servers, including those added to it later and not those taken out of it, in their list and the MCP's `ssh_servers` tool, and their agent SHALL be able to run commands on each with `ssh`, written `<organization>/<group>/<server>`, logging in with the server's credential, even when that credential isn't shared with the member. That use SHALL NOT let the member see the credential, pick it for another server, or edit, delete or change the group or its servers. Users who are neither the owner nor a member of one of the group's organizations SHALL NOT see or use its servers, admins included.

#### Scenario: A member runs a command through a shared group

- **WHEN** `luis` shares his group `produccion`, holding `web-1`, which logs in with `ana`'s `deploy`, with `infra`, and the agent of `marta`, a member of `infra` but not of `equipo-docs`, calls `ssh` on `infra/produccion/web-1`
- **THEN** the command SHALL run on `web-1` as `deploy`'s user, and `marta` SHALL NOT see `deploy` among her credentials

#### Scenario: A server added later

- **WHEN** `luis` adds `cache-1` to `produccion`, already shared with `infra`
- **THEN** `marta` SHALL see `infra/produccion/cache-1` without any other change

#### Scenario: A server taken out

- **WHEN** `luis` takes `web-1` out of `produccion`
- **THEN** `marta`'s `ssh` on `infra/produccion/web-1` SHALL be a tool error saying no such server is available to her

#### Scenario: Outside the organization

- **WHEN** `pablo`, who is not in `infra`, calls `ssh` on `infra/produccion/web-1`
- **THEN** the result SHALL be a tool error saying no such server is available to him, and nothing SHALL run

### Requirement: Servers and groups tabs

`/me/ssh` SHALL have three tabs: servers, groups and credentials (`ssh-credentials`), opening on servers. While `SECRETS_ENCRYPTION_KEY` is unset, the page SHALL say that SSH is not configured on this server instead of the tabs. All text SHALL be in Spanish.

The servers tab SHALL list the user's servers with their name, description, host and port, credential name and username, whether each is usable (or why not), the groups each is in, the organizations those groups share it with and last use. It SHALL offer to create one (name, description, host, port, a button that reads the server's key and shows its algorithm and fingerprint to confirm, and the credential, picked among the user's own and those shared with them), to edit one, to delete one after a confirmation and to see its recent usage. A user without credentials SHALL be told to create one in the credentials tab first. Below, it SHALL list the servers shared with the user, read-only, with their organization, group, owner and the address to give the agent.

The groups tab SHALL list the user's groups with their description, servers and the organizations each is shared with, and SHALL offer to create one and edit one (name, description, and its servers picked among the user's own), to change its sharing with the same control as the secrets, and to delete one after a confirmation saying its servers are kept.

#### Scenario: Creating a server

- **WHEN** the user fills in name `web-1`, host `10.0.0.12`, reads its key, picks `deploy` and saves
- **THEN** `web-1` SHALL be listed as usable with `deploy` and that fingerprint

#### Scenario: No credentials yet

- **WHEN** a user without own or shared credentials opens the server form
- **THEN** the credential field SHALL say to create one first, with a link to the credentials tab

#### Scenario: Sharing a group from the form

- **WHEN** `luis` edits `produccion`, picks `infra` and saves
- **THEN** `produccion` SHALL show `infra`, and `marta` SHALL see its servers in her shared list
