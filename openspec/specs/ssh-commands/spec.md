# ssh-commands Specification

## Purpose
Lets an agent connected to the MCP list the SSH servers and credentials its user can use, add, change and delete the user's own servers and groups, and run one command at a time on a server, with the platform opening the connection with the server's credential, so the agent never sees a password or key, and with every call recorded for the server's owner.

## Requirements

### Requirement: Servers tool

The MCP `ssh_servers` tool SHALL take no arguments and return the caller's own servers in name order, then the servers shared with the caller in organization and name order, each with the name to call it by (`<name>` for the caller's own, `<organization>/<group>/<server>` for a shared one, once per organization and group it comes through), its description, host, port, host key fingerprint, the username it logs in as, and whether it is usable or why not; an own one SHALL also carry the reference of its credential as `ssh_credentials` writes it and the caller's groups it is in, and a shared one its organization, group and owner's name and no credential reference. After the servers it SHALL list the caller's own groups, each with its description, its servers and the organizations it is shared with. It SHALL NOT return a password, key or passphrase. With no servers, the text SHALL say that the user can add them on the full address of `/me/ssh`. The result SHALL also carry the list as structured content. The tool SHALL be declared read-only and idempotent.

#### Scenario: Listing

- **WHEN** the user has the server `web-1` in their group `web`, and `db-1` reaches them through the group `datos` shared with `infra`, and the agent calls `ssh_servers`
- **THEN** the text SHALL list `web-1` and then `infra/datos/db-1`, each with its host, port, username and description, then the group `web` with `web-1`, and no secret

#### Scenario: No servers

- **WHEN** a user without own or shared servers calls `ssh_servers`
- **THEN** the result SHALL NOT be an error, and its text SHALL say to add them on the full address of `/me/ssh`

### Requirement: Credentials tool

The MCP `ssh_credentials` tool SHALL take no arguments and return the caller's own SSH credentials in name order, then those shared with the caller in organization and name order, each with the reference to give `ssh_save_server` (`<name>` for the caller's own, `<organization>/<name>` for a shared one), its description, username, kind and whether it is unreadable; a shared one SHALL also carry its owner's name. It SHALL NOT return a password, key or passphrase. With no credentials, the text SHALL say that credentials are created on the full address of `/me/ssh`, because the agent can't create them. The tool SHALL be declared read-only and idempotent.

#### Scenario: Listing credentials

- **WHEN** the user has the credential `deploy` and `ana`'s `root-key` is shared with them through `infra`, and the agent calls `ssh_credentials`
- **THEN** the text SHALL list `deploy` and `infra/root-key` with their usernames and kinds, and no secret part

#### Scenario: No credentials

- **WHEN** a user without own or shared credentials calls `ssh_credentials`
- **THEN** the result SHALL NOT be an error, and its text SHALL say to create one on the full address of `/me/ssh`

### Requirement: Managing servers and groups from the MCP

The MCP `ssh_save_server` tool SHALL create or update one of the caller's own servers, by name, with the rules of `ssh-servers` (shape, credential access, unique names per organization). It SHALL take:

- `name`: the server's name; an existing own server of that name is updated, otherwise one is created;
- `description`: optional; on update, leaving it out keeps the stored one and an empty string removes it;
- `host` and `port`: required on create, `port` 22 unless set; on update, left out they keep the stored ones;
- `credential`: a reference from `ssh_credentials` (`<name>` or `<organization>/<name>`), required on create;
- `hostKey`: an optional SHA-256 fingerprint.

When the server is created, or its host or port change, without a `hostKey`, the tool SHALL read the key the server presents (as `scanHostKey` does) and store it; with a `hostKey`, it SHALL store that one. Either way the result SHALL show the stored algorithm, when known, and fingerprint, so the agent can tell the user what was trusted. An unreachable host without a `hostKey` SHALL fail with a tool error and store nothing. The tool SHALL NOT change which groups the server is in; the result SHALL list them and say that groups are shared on `/me/ssh`.

The MCP `ssh_delete_server` tool SHALL take a `name` and delete that own server, taking it out of its groups and leaving its usage log. Neither tool SHALL act on a server shared with the caller: naming one, or an unknown name for `ssh_delete_server`, SHALL be a tool error saying it isn't one of the caller's servers.

The MCP `ssh_save_group` tool SHALL create or update one of the caller's own groups, by name, taking `name`, an optional `description` (kept when left out on update, removed with an empty string) and an optional `servers`, the whole list of the caller's own server names it holds (kept when left out on update, empty on create). A name that isn't one of the caller's servers SHALL be a tool error naming it, storing nothing. The result SHALL show the group's servers and the organizations it is shared with, and SHALL say that groups are shared on `/me/ssh`. The MCP `ssh_delete_group` tool SHALL take a `name` and delete that own group, keeping its servers; an unknown name SHALL be a tool error.

The four tools SHALL be available to every user while the secrets key is set, through any of the user's API keys, even though the `v1.sshServer` procedures that change servers still require a browser session. `ssh_save_server` SHALL be declared not read-only, not destructive, not idempotent and open-world; `ssh_save_group` not read-only, not destructive, idempotent and not open-world; `ssh_delete_server` and `ssh_delete_group` not read-only, destructive, idempotent and not open-world.

#### Scenario: Creating a server from the MCP

- **WHEN** the agent calls `ssh_save_server` with name `web-1`, host `10.0.0.12` and credential `deploy`, and no host key
- **THEN** `web-1` SHALL be stored with port 22, `deploy` and the key `10.0.0.12` presented, and the result SHALL show that key's fingerprint

#### Scenario: Changing only the credential

- **WHEN** the agent calls `ssh_save_server` with name `web-1` and credential `infra/root-key`
- **THEN** `web-1` SHALL keep its host, port, description and host key, and log in with `infra/root-key`

#### Scenario: A credential not available

- **WHEN** the agent calls `ssh_save_server` with credential `ajena/deploy`, which isn't shared with the caller
- **THEN** the result SHALL be a tool error saying no such credential is available, and nothing SHALL be stored

#### Scenario: A shared server

- **WHEN** the agent calls `ssh_delete_server` with `infra/produccion/web-1`, shared with the caller
- **THEN** the result SHALL be a tool error saying it isn't one of the caller's servers, and the server SHALL remain

### Requirement: Running a command

The MCP `ssh` tool SHALL take:

- `server`: the name of one of the caller's servers, or `<organization>/<group>/<server>` of one shared with the caller through a group;
- `command`: a non-empty string of up to 16384 characters, run as one command line by the remote user's shell, without a terminal;
- `stdin`: an optional string of up to 1 MiB written to the command's standard input, which is then closed;
- `timeoutSeconds`: an optional integer from 1 to 600, 60 unless set.

It SHALL open a new connection, check the host key (`ssh-servers`), log in with the server's credential, run the command, and close the connection when the command ends or the time runs out. The result SHALL hold the exit code (or the signal that ended the command), `stdout` and `stderr`, each cut to its first 64 KiB and marked as cut when it was longer, and the duration. A command that ends with a non-zero code SHALL NOT be a tool error. Every occurrence of the credential's password, passphrase or private key lines in the output, raw or in the encodings the secrets' masking covers, SHALL be replaced with `[secret]`.

The tool SHALL fail with a tool error that says why, without running anything, when the server isn't available to the caller, its credential is unavailable, unreadable or missing, the host can't be reached within 10 seconds, the host key doesn't match, or the login is refused; the error SHALL name the server and SHALL NOT hold a secret part. When the time runs out, it SHALL close the connection and return what the command printed so far, marked as timed out.

The tool SHALL be declared not read-only, destructive, not idempotent and open-world. Its description SHALL say that each call is a separate connection (no state is kept between calls), that there is no terminal, and that secrets are masked in the output.

#### Scenario: A command

- **WHEN** the agent calls `ssh` with server `web-1` and command `uptime`
- **THEN** the result SHALL hold exit code 0, the output of `uptime` on `web-1` and the duration

#### Scenario: Non-zero exit

- **WHEN** the agent runs `ls /no-existe` on `web-1`
- **THEN** the result SHALL NOT be marked as an error, and SHALL hold the non-zero exit code and the `stderr` message

#### Scenario: Masked password

- **WHEN** the credential of `web-1` has the password `s3cr3t` and the command prints `s3cr3t`
- **THEN** the returned output SHALL show `[secret]` in its place

#### Scenario: Timeout

- **WHEN** the agent runs `sleep 120` on `web-1` with `timeoutSeconds` 5
- **THEN** after about 5 seconds the result SHALL say the command timed out, and the connection SHALL be closed

#### Scenario: Login refused

- **WHEN** the server rejects the credential's password
- **THEN** the result SHALL be a tool error saying the server refused the login for that username, without the password

### Requirement: SSH usage log

Every `ssh` call SHALL be recorded with the calling user, the API key used (or none, for a session), the server and its name as written (a shared one with its organization and group), the command cut to its first 1000 characters with the credential's secret parts masked, the outcome (exit code, signal, timeout, or the reason it failed or was refused), the duration and the time. The log SHALL NOT hold the standard input or the output. Each server SHALL show the time of its last use, by whoever used it.

`v1.sshServer.usage` SHALL return, newest first, with keyset pagination and an optional filter by server, the calls the caller made and the calls anyone made on a server the caller owns, each with the name of the user who made it. A member SHALL NOT see the calls other members made on a shared server. The job that purges the secrets' usage log SHALL also delete SSH log entries older than 90 days.

#### Scenario: The owner sees a member's call

- **WHEN** `marta`'s agent runs `df -h` on `infra/produccion/web-1` and `luis`, its owner, reads its usage
- **THEN** he SHALL see that call, made by `marta`, with the command `df -h` and its exit code, and not its output

#### Scenario: Old entries purged

- **WHEN** the purge job runs and an SSH log entry is 91 days old
- **THEN** that entry SHALL be deleted and newer ones SHALL remain

#### Scenario: A group from the MCP

- **WHEN** the agent calls `ssh_save_group` with name `produccion` and servers `web-1` and `db-1`
- **THEN** the caller's group `produccion` SHALL hold exactly those two servers, and the result SHALL say it is shared on `/me/ssh`

#### Scenario: A server that isn't the caller's

- **WHEN** the agent calls `ssh_save_group` with servers `web-1` and `infra/datos/db-1`
- **THEN** the result SHALL be a tool error naming `infra/datos/db-1`, and nothing SHALL be stored
