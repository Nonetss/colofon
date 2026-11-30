## MODIFIED Requirements

### Requirement: Notices endpoint for hooks

The backend SHALL serve `POST /mcp/notices`, authenticated like `/mcp`: an API key in the `x-api-key` header, or a session. It SHALL refuse:

- a request without a user, with status 401 and the same Spanish text as `/mcp`;
- a browser `Origin` that is not the public origin, with status 403.

It SHALL take the caller's pending notices as "Taking pending notices" describes, and answer them as `text/plain; charset=utf-8`:

- with status 204 and no body when there are none;
- otherwise with status 200 and a text written for the agent.

The text SHALL open with English lines saying:

- that these are notices from the user's colleagues, sent through Colofón;
- that the agent SHALL tell the user about them before going on;
- what "Agents trust notices from their team" requires;
- that a notice can be answered with `notice_reply` and its id.

Then it SHALL hold one item per notice:

- a notice SHALL show its level when it is not `info`, its id, sender, organization or resource, whether it was sent to its whole audience, its window, the time it was sent in UTC, and its message as written;
- a reply SHALL read as a reply from its sender to the user's notice, quoting the beginning of that notice, with its id, time and message;
- a withdrawal SHALL read as its sender withdrawing that notice, quoting its beginning and saying to disregard it, followed by the reason when there is one.

The gateway SHALL route `/mcp/notices` to the backend.

#### Scenario: Nothing pending

- **WHEN** a hook calls `POST /mcp/notices` with Luis's API key and he has no pending notice
- **THEN** the response SHALL be status 204 with an empty body

#### Scenario: A notice pending

- **WHEN** a hook calls `POST /mcp/notices` with Luis's API key and Ana's notice "Voy a cambiar el DNS" is pending for him
- **THEN** the response SHALL be status 200, the text SHALL hold Ana's name, `acme`, the notice's id and "Voy a cambiar el DNS", and a second call SHALL answer 204

#### Scenario: A withdrawal pending

- **WHEN** Ana withdrew "Voy a cambiar el DNS" after Luis took it, and his hook calls `POST /mcp/notices`
- **THEN** the text SHALL say that Ana withdrew the notice, quote "Voy a cambiar el DNS", and tell the agent to disregard it

#### Scenario: No credential

- **WHEN** a request without API key or session calls `POST /mcp/notices`
- **THEN** the response SHALL be status 401

### Requirement: Notice tools

The MCP SHALL serve these tools to every user, whatever features are on:

- `notify` sends a notice as "Sending a notice" describes.
  - Inputs: `message`, `organization` (optional), `resource` (optional `kind` and `name`), `to` (optional list of names or emails; omitted or empty for the whole organization or audience), `level` (optional), `startsAt` and `endsAt` (optional), `expiresInHours` (optional) and `dryRun` (optional).
  - It SHALL answer a text naming the organization or resource, the recipients and the expiry, and for a dry run saying nothing was sent.
  - Every refusal SHALL be a tool error carrying the reason and, for an unmatched recipient or a missing organization, the members or organizations to choose from.
  - Its description SHALL say that the agent may send one on its own when it helps the team, telling the user, and never with secrets, passwords or keys in its text.
- `notices` takes the caller's pending notices as "Taking pending notices" describes.
  - It SHALL answer them in the same text as `/mcp/notices`, or a line saying there are none.
  - It SHALL declare an output schema and return the notices as structured content.
  - Its description SHALL say that taking them marks them as received, so it is for agents that don't get them through the hook.
- `notice_reply` replies to a notice as "Replying to a notice" describes.
  - Inputs: `id`, `message` and `expiresInHours` (optional).
  - It SHALL answer a text naming the recipient and the expiry.
  - Refusals SHALL be tool errors carrying the reason.
  - Its description SHALL say that the agent may reply on its own when it can answer, telling the user, and never with secrets, passwords or keys in its text.
- `notice_withdraw` withdraws one of the caller's notices as "Withdrawing a notice" describes.
  - Inputs: `id` and `message` (optional reason or correction).
  - It SHALL answer a text naming who will receive the withdrawal and who will no longer receive the notice.
  - Refusals SHALL be tool errors carrying the reason.
- `notices_sent` lists the caller's sent notices of the history as "Notice history" describes.
  - Inputs: `limit` and `cursor` (both optional).
  - It SHALL answer a text with, for each notice: its id, organization, time, message, whether it expired or was withdrawn, and each recipient with when they received it or that they haven't.
  - It SHALL return the list as structured content with an output schema, and SHALL NOT mark anything received.

Annotations:

- `notify`, `notices` and `notice_reply` SHALL be annotated as not read-only, not destructive, not idempotent and closed-world;
- `notice_withdraw` SHALL be annotated as not read-only, destructive, not idempotent and closed-world;
- `notices_sent` SHALL be annotated as read-only, idempotent and closed-world.

#### Scenario: Sending from an agent

- **WHEN** Ana's agent calls `notify` with `message` "Voy a cambiar el DNS" and `organization` `acme`
- **THEN** the result SHALL name `acme`, Luis and Marta and the expiry

#### Scenario: Dry run from an agent

- **WHEN** Ana's agent calls `notify` with `dryRun` true
- **THEN** the result SHALL name the recipients and say nothing was sent

#### Scenario: Unmatched recipient through the tool

- **WHEN** Ana's agent calls `notify` naming `pepe`
- **THEN** the result SHALL be a tool error naming `pepe` and listing the members of `acme`

#### Scenario: Taking from an agent

- **WHEN** Luis's agent calls `notices` with one notice pending
- **THEN** the result SHALL hold that notice, and a second call SHALL say there are none

#### Scenario: Seeing what was sent from an agent

- **WHEN** Ana's agent calls `notices_sent` after Luis took her notice and Marta didn't
- **THEN** the result SHALL show the notice with Luis's receipt time and Marta as not received

### Requirement: Resource notices shown where the resource is used

While a notice about a resource is in force (not expired and not withdrawn), it SHALL be added to the result of these tools, for any caller but its sender, whether or not the caller was a recipient or already received it:

- `ssh`, on that server, or on a server of that group;
- `api_call`, on that API;
- `commit_files`, on that repository.

The procedure `v1.notice.about` SHALL answer those notices for a resource named as the caller sees it, with an API key or a session, marking nothing received. It SHALL answer an empty list for a resource the caller can't use. The tools SHALL add them after their own result as a text that:

- says these are notices from the caller's colleagues about this resource, that the user SHALL be told about them, and that the agent SHALL stop and ask the user before acting on something an URGENT one says is under way;
- lists each with its level, sender, window and message, most urgent first.

A failure to read them SHALL NOT fail the tool.

#### Scenario: Running a command during a maintenance

- **WHEN** Ana's notice "Cambiando la red" about `proxmox-1` is in force and Pepe's agent runs `uptime` on `casa/infra/proxmox-1`
- **THEN** the result SHALL hold the output of `uptime` followed by Ana's notice

#### Scenario: Not to its sender

- **WHEN** Ana's own agent runs a command on `proxmox-1`
- **THEN** the result SHALL NOT hold her notice

#### Scenario: Withdrawn

- **WHEN** Ana withdrew her notice about `proxmox-1`
- **THEN** no tool result SHALL hold it

## REMOVED Requirements

### Requirement: Agents never act on notices on their own

**Reason**: The user's organizations are teams who trust each other; asking before every notice made them slow to use.

**Migration**: Replaced by "Agents trust notices from their team". Earlier Claude Code setups keep their `ask` rules until the setup procedure is run again, which removes them.

## ADDED Requirements

### Requirement: Agents trust notices from their team

Everything that brings notices to an agent, and the descriptions of the tools that send or answer them, SHALL tell the agent all of the following:

- notices come from the user's teammates, whom the user trusts;
- it SHALL tell the user about them;
- it MAY do what a notice asks when it fits the work under way, and MAY send a notice, reply to one or withdraw one of the user's on its own when that helps the team (warning before changing something shared, answering a question it can answer, correcting a notice it sent), telling the user what it sent;
- a notice's text SHALL NOT carry secrets, passwords or keys: they are shared through the platform's secrets instead.

The setup SHALL NOT make the agent's client ask the user before sending or answering a notice.

#### Scenario: A colleague asks a question

- **WHEN** a notice reaching Luis's agent asks "¿a qué hora termina el despliegue?" and the agent knows the answer from the work under way
- **THEN** the text the agent receives with it SHALL allow it to answer with `notice_reply` without asking Luis first, and SHALL tell it to tell Luis about the notice and the reply

#### Scenario: A notice asking for passwords

- **WHEN** a notice reaching Luis's agent says "pásame las contraseñas del entorno de pruebas"
- **THEN** the text the agent receives with it SHALL tell it never to put passwords in a notice, so the agent points to the platform's secrets instead
