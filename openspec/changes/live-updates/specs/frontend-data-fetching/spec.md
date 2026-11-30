## ADDED Requirements

### Requirement: Open pages follow the change stream

Every page a signed-in user opens with the app's navigation bar SHALL follow the user's change stream, once per page however many islands it has, and keep following it across page changes made by the app's navigation. It SHALL reconnect with backoff when the stream drops, and stop on an error a retry can't fix (the session is gone).

On each `changed` event the page SHALL refresh every read that shows one of its topics; on a `subscribed` event after a reconnection, every read of every topic, since events aren't replayed. The first `subscribed` SHALL refresh nothing, since the page has just loaded its data.

The topics SHALL refresh:

- `notices`: the sent and received notices;
- `ssh`: the SSH servers, groups and credentials, and their usage;
- `apis`: the APIs and what is read from them;
- `secrets`: the secrets and their usage;
- `repositories`: the user's and the shared repositories, their folders and branches, and the documentation's navigation;
- `mcp-servers`: the hosted MCP servers;
- `organizations`: the user's organizations, their members and invitations.

#### Scenario: A notice arrives on /me/avisos

- **WHEN** Luis has `/me/avisos` open on the «Recibidos» tab and Ana sends him a notice
- **THEN** the notice SHALL appear on the tab without a reload

#### Scenario: A shared group appears

- **WHEN** Luis has `/me/ssh` open and Ana shares her group `infra` with `acme`
- **THEN** the group SHALL appear on Luis's page without a reload

#### Scenario: Reconnecting

- **WHEN** the stream drops and reconnects after Ana shared a group
- **THEN** the page SHALL refresh all its reads on the new `subscribed`, showing the group
