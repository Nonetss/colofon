# live-updates Specification

## Purpose
Keeps the pages a signed-in user has open current with what other people, other tabs and agents change: notices, shared resources and organizations, pushed by the backend over one event stream per user instead of waiting for a reload.

## Requirements

### Requirement: One change stream per signed-in user

The backend SHALL serve a procedure that opens an event stream for the calling user, with a browser session. It SHALL:

- send `subscribed` once it is listening;
- then send `changed`, with the list of topics that changed for that user, each time a change reaches them;
- carry no data of the changed resources, only the topics;
- not replay events sent while the stream was closed;
- end quietly when the caller leaves or the backend shuts down.

The topics SHALL be `notices`, `ssh`, `apis`, `secrets`, `repositories`, `mcp-servers` and `organizations`. A stream SHALL only receive the changes published to its own user.

#### Scenario: Opening the stream

- **WHEN** Luis opens the stream with his session
- **THEN** the first event SHALL be `subscribed`

#### Scenario: A change for someone else

- **WHEN** a change is published to Marta only
- **THEN** Luis's stream SHALL NOT receive it

#### Scenario: Without a session

- **WHEN** a request without a session opens the stream
- **THEN** it SHALL be refused with `UNAUTHORIZED`, and one with an API key with `FORBIDDEN`

### Requirement: Notice changes reach sender and recipients

A notice change SHALL publish the `notices` topic, from the browser, the MCP and the hook endpoint alike:

- sending a notice, to its sender and every recipient;
- replying to one, to the reply's sender and its recipient;
- withdrawing one, to its sender and every recipient;
- taking notices, to the recipient who took them and the sender of each one taken, whose sent list shows when it was received.

A dry run SHALL publish nothing.

#### Scenario: A notice sent from an agent

- **WHEN** Ana's agent sends a notice to Luis and Marta while Ana has `/me/avisos` open in a browser
- **THEN** Ana, Luis and Marta SHALL each receive `changed` with `notices`

#### Scenario: A notice taken by the hook

- **WHEN** Luis's hook takes Ana's notice
- **THEN** Ana SHALL receive `changed` with `notices`

### Requirement: Shared resource changes reach everyone who can see them

Creating, changing, deleting or sharing one of a user's resources SHALL publish its topic to its owner and to every member of every organization it is shared with, before and after the change, so that a member who loses access is told too:

- an SSH server, group or credential: `ssh`;
- an API: `apis`;
- a secret: `secrets`;
- a repository of a user, including the result of each sync that changes its status or its commit: `repositories`;
- a hosted MCP server: `mcp-servers`.

This SHALL hold whether the change comes from the browser or from the documentation MCP.

#### Scenario: Sharing a group

- **WHEN** Ana shares her SSH group `infra` with the organization `acme`, whose members are Luis and Marta
- **THEN** Ana, Luis and Marta SHALL each receive `changed` with `ssh`

#### Scenario: Unsharing an API

- **WHEN** Ana stops sharing her API `grafana` with `acme`
- **THEN** Luis and Marta SHALL receive `changed` with `apis`

#### Scenario: Saved from an agent

- **WHEN** Ana's agent saves an SSH server with `ssh_save_server`
- **THEN** Ana SHALL receive `changed` with `ssh`

### Requirement: Organization changes reach their members

A change to an organization SHALL publish `organizations` to every member before and after the change, and to the invited user, when they have an account, for an invitation sent, cancelled, accepted or rejected. A change of membership (joining, leaving, being removed, the organization deleted) SHALL also publish `ssh`, `apis`, `secrets`, `repositories` and `mcp-servers` to those same users, since what they can use changes with it.

#### Scenario: A member leaves

- **WHEN** Luis leaves `acme`
- **THEN** Luis, Ana and Marta SHALL receive `changed` with `organizations` and the resource topics

#### Scenario: An invitation

- **WHEN** Ana invites Pepe, who has an account, to `acme`
- **THEN** Pepe SHALL receive `changed` with `organizations`

### Requirement: Publishing never fails a change

A failure to work out who is affected or to publish SHALL be logged and SHALL NOT fail or undo the change that caused it. Publishing SHALL happen only after the change is stored.

#### Scenario: The audience query fails

- **WHEN** Ana shares a group and reading the organizations' members fails
- **THEN** the share SHALL succeed and the failure SHALL be logged
