# team-notices Specification

## Purpose
Lets a user warn the agents of the people they work with about something they are about to do: a short notice sent through Colofón to some members of one of their organizations, or to all of them, that reaches each recipient's agent exactly once, with a page to see what was sent and received.

## Requirements

### Requirement: Sending a notice

A signed-in user, from a browser session or with an API key, SHALL be able to send a notice to members of an organization they belong to. A notice SHALL have:

- a message of 1 to 2000 characters after trimming, kept as written;
- the organization, named by its slug; it MAY be omitted only when the sender belongs to exactly one organization, and SHALL be omitted for a notice about a resource (see "Notices about a resource");
- its recipients: either a list of members, each named by their email or their name (case-insensitive), or none, which addresses the whole organization;
- a lifetime in hours, from 1 to 168, 24 when omitted, unless the window has an end (see "Notice window and level");
- a level, and optionally a window.

The recipients SHALL be fixed when the notice is sent:

- for the whole organization, every member except the sender;
- for a list, the members it names, without the sender.

The sender SHALL never receive their own notice, unless the send asks to include them (`includeSelf`), which adds the sender as one more recipient so they can see how a notice arrives without a second account.

The send SHALL be refused, recording nothing, when:

- the sender belongs to no organization, or the slug names none they belong to (`NOT_FOUND`);
- the organization is omitted while the sender belongs to several (`BAD_REQUEST`, naming the sender's organizations by slug);
- a name or email matches no member of the organization, or matches more than one (`BAD_REQUEST`, naming each unmatched or ambiguous entry and listing the organization's members by name and email);
- after removing the sender there is no recipient left (`BAD_REQUEST`).

On success it SHALL answer the notice's id, its organization or resource, its expiry and the names of its recipients.

A send MAY be a dry run. A dry run SHALL apply the same validation and refusals, store nothing, and answer with no id, saying it was a dry run, with the recipients and the expiry the notice would have.

#### Scenario: Whole organization

- **WHEN** Ana, member of `acme` with Luis and Marta, sends "Voy a cambiar el DNS" to `acme` without recipients
- **THEN** the notice SHALL be stored with Luis and Marta as its recipients, not Ana, expiring 24 hours later

#### Scenario: Specific people

- **WHEN** Ana sends a notice to `acme` naming `luis@acme.test`
- **THEN** only Luis SHALL be its recipient

#### Scenario: Unknown recipient

- **WHEN** Ana sends a notice to `acme` naming `pepe`, who is not a member
- **THEN** the send SHALL fail with `BAD_REQUEST` naming `pepe` and listing the members of `acme`, and no notice SHALL be stored

#### Scenario: Organization not given

- **WHEN** Ana belongs to `acme` and `casa` and sends a notice without an organization
- **THEN** the send SHALL fail with `BAD_REQUEST` naming `acme` and `casa`

#### Scenario: Only the sender

- **WHEN** Ana is the only member of `solo` and sends a notice to `solo`
- **THEN** the send SHALL fail with `BAD_REQUEST`

#### Scenario: Dry run

- **WHEN** Ana sends a dry run to `acme` without recipients
- **THEN** the answer SHALL name Luis and Marta and say it was a dry run, and no notice SHALL be stored

#### Scenario: Trying it on oneself

- **WHEN** Ana, alone in `solo`, sends a notice to `solo` with `includeSelf`
- **THEN** the notice SHALL be stored with Ana as its only recipient, and her next take SHALL receive it

### Requirement: Taking pending notices

A signed-in user, from a browser session or with an API key, SHALL be able to take their pending notices: those that are

- addressed to them;
- not expired and not withdrawn;
- not yet taken;
- in organizations the user and the sender still belong to, or about a resource.

Taking them SHALL mark them as taken for that user in the same operation, so that each notice reaches each recipient exactly once: when several requests of the same user take notices at the same time, each notice SHALL be answered to only one of them.

Each taken notice SHALL be answered, oldest first, with:

- its id;
- its kind: notice, reply or withdrawal;
- the message of the notice it refers to, for a reply or a withdrawal, or nothing once that notice is gone from the history;
- its sender's name;
- the organization's slug and name, or the resource's kind and name;
- its level and window;
- whether it was sent to the whole organization;
- when it was sent;
- its message.

Taking notices SHALL NOT affect other recipients of the same notice.

#### Scenario: Two agents of the same person

- **WHEN** Luis has a pending notice and two of his agents take notices at the same time
- **THEN** exactly one of them SHALL receive it and the other SHALL receive none

#### Scenario: Other recipients unaffected

- **WHEN** Luis takes a notice also addressed to Marta
- **THEN** Marta's next take SHALL still receive it

#### Scenario: Expired notice

- **WHEN** a notice to Luis expired before he took it
- **THEN** his take SHALL NOT receive it

#### Scenario: Withdrawn notice

- **WHEN** Ana withdrew a notice to Luis before he took it
- **THEN** his take SHALL NOT receive it

#### Scenario: Recipient left the organization

- **WHEN** Luis left `acme` after a notice to him was sent there
- **THEN** his take SHALL NOT receive it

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

### Requirement: Notice history

A signed-in user SHALL be able to list the notices of the last 30 days, newest first, paginated:

- the notices they sent, each with:
  - its kind, the message of the notice it refers to, its message, and its organization or resource;
  - its level and window, whether it was sent to the whole organization or audience, when it was sent, its expiry and when it was withdrawn (empty unless withdrawn);
  - each recipient with their name, email and when they received it (empty while not received);
- the notices addressed to them, each with:
  - its kind, the message of the notice it refers to, its sender's name, its organization or resource, and its message;
  - its level and window, whether it was sent to the whole organization or audience, when it was sent, its expiry and when it was withdrawn;
  - when they received it (empty while not received).

Withdrawals SHALL appear only among the received notices: in the sent list, the withdrawn notice shows when it was withdrawn instead.

Listing SHALL NOT mark any notice as received, so a notice the user reads on the page still reaches their agent. The sent list SHALL accept a browser session or an API key. The received list SHALL refuse an API key with `FORBIDDEN`.

#### Scenario: Seeing who received it

- **WHEN** Ana sent a notice to Luis and Marta and only Luis's agent took it
- **THEN** Ana's sent list SHALL show the notice with Luis's receipt time and Marta's empty

#### Scenario: Reading does not take

- **WHEN** Luis lists his received notices on the page while one is pending
- **THEN** it SHALL be listed without a receipt time, and his agent's next take SHALL still receive it

#### Scenario: Older than 30 days

- **WHEN** a notice was sent 31 days ago
- **THEN** it SHALL appear in neither list

#### Scenario: Withdrawn in the sent list

- **WHEN** Ana withdrew a notice that Luis had taken
- **THEN** her sent list SHALL show the notice with its withdrawal time, and not the withdrawal sent to Luis

### Requirement: Old notices are purged

A code-scheduled cron job SHALL delete, once a day, every notice sent more than 30 days ago, with its recipients. Notices that have expired but are newer SHALL be kept for the history. The job SHALL NOT be reachable over HTTP.

#### Scenario: Daily purge

- **WHEN** the purge runs with one notice sent 31 days ago and another sent 2 days ago that expired yesterday
- **THEN** only the 31-day-old notice and its recipients SHALL be deleted

### Requirement: Notices page on the profile

The profile section SHALL have a notices page (`/me/avisos`), shown to every signed-in user, that reads like a chat: the user's conversations (see «Notice conversations») beside the open one.

- **The conversation list** SHALL show, for each conversation: who it is with («Para toda la organización Acme», «Para todos los que usan el servidor proxmox-1», the named recipients, or the sender of a notice the user received), the beginning of its latest message and when it was sent. The most recently active conversation SHALL open first. Below the width where both fit, the list and the open conversation SHALL take turns, with a way back to the list.
- **The open conversation** SHALL show its organization or resource, and its messages oldest first:
  - the user's own messages on one side and the others' on the other, each with its sender's name, when it was sent, its level when it is not `info` («Aviso», «Urgente») and its window;
  - under each of the user's own messages, each recipient with whether they received it and when, and whether the message is still in force, expired or was withdrawn;
  - each message addressed to the user with whether it reached their agent: «Recibido» with the time, «Pendiente», «Retirado» or «No llegó»;
  - a withdrawal as a line across the conversation, with its reason when it has one.
- **Replying.** When the conversation holds a notice or reply, not a withdrawal, addressed to the user, it SHALL end with a box to reply to the latest of them, naming whom it answers; the user SHALL be able to choose another of them to answer instead. Sending SHALL post the reply, which then shows in the conversation.
- **Withdrawing.** Each of the user's own messages not yet withdrawn SHALL have a «Retirar» action. It SHALL open a dialog with an optional reason or correction, confirm, withdraw the message, and refresh the conversation.

The page SHALL show an empty state explaining how notices are sent (asking the agent) and received (the hook from the agents setup), linking to `/me/skills`. The page SHALL NOT start new conversations: it only replies to the user's received messages and withdraws their own. All text SHALL be in Spanish.

#### Scenario: Pending and expired

- **WHEN** Luis has one notice not yet taken that expires tomorrow and another that expired without being taken
- **THEN** their conversations SHALL show the first as «Pendiente» and the second as «No llegó»

#### Scenario: Nothing sent

- **WHEN** a user who never sent nor received a notice opens the page
- **THEN** the page SHALL show the empty state with the link to `/me/skills`

#### Scenario: Withdrawing from the page

- **WHEN** Ana presses «Retirar» on her notice, writes "Era mañana" and confirms
- **THEN** her message SHALL show as withdrawn, and no longer offer «Retirar»

#### Scenario: Replying from the page

- **WHEN** Luis opens Ana's notice, writes "Ok" in the reply box and sends it
- **THEN** the conversation SHALL show his reply after Ana's notice, on his side

#### Scenario: A maintenance on a server

- **WHEN** Pepe received Ana's `urgent` notice about `proxmox-1` from 18:00 to 19:00
- **THEN** the conversation SHALL show «Servidor proxmox-1», «Urgente» and the window

### Requirement: Withdrawing a notice

The sender of a notice SHALL be able to withdraw it, from a browser session or with an API key, optionally with a reason or correction of at most 2000 characters after trimming. Withdrawing SHALL:

- mark the notice as withdrawn, so no recipient takes it from then on;
- send a withdrawal to every recipient who had already taken it. The withdrawal is a notice of its own, delivered once to each like any other. It names the withdrawn notice and carries the reason, or nothing.

It SHALL answer the notice's id, when it was withdrawn, the names of the recipients who will receive the withdrawal and the names of those who will no longer receive the notice.

The withdrawal SHALL be refused, changing nothing, when:

- the notice doesn't exist or wasn't sent by the caller (`NOT_FOUND`);
- it is a withdrawal itself, or it was already withdrawn (`CONFLICT`).

A notice that has expired MAY still be withdrawn, so that those who received it learn it no longer holds.

#### Scenario: Withdrawn before anyone took it

- **WHEN** Ana withdraws her notice to Luis and Marta, and neither has taken it
- **THEN** their next takes SHALL NOT receive it, and no withdrawal SHALL be sent

#### Scenario: Withdrawn after one took it

- **WHEN** Luis took Ana's notice, Marta didn't, and Ana withdraws it with "Era mañana, no hoy"
- **THEN** Luis's next take SHALL receive the withdrawal, quoting the notice and carrying "Era mañana, no hoy", and Marta's next take SHALL receive nothing for it

#### Scenario: Someone else's notice

- **WHEN** Luis tries to withdraw Ana's notice
- **THEN** the request SHALL fail with `NOT_FOUND`

#### Scenario: Twice

- **WHEN** Ana withdraws a notice she already withdrew
- **THEN** the request SHALL fail with `CONFLICT`

### Requirement: Replying to a notice

A recipient of a notice SHALL be able to reply to it, from a browser session or with an API key, with a message of 1 to 2000 characters after trimming and a lifetime in hours from 1 to 168 (24 when omitted). The reply SHALL be a notice in the same organization:

- addressed only to the replied notice's sender;
- linked to the replied notice;
- delivered once, like any other.

A reply MAY itself be replied to. Replying to a withdrawn notice SHALL be allowed. On success the reply SHALL answer its id, its organization, the recipient's name and its expiry.

The reply SHALL be refused, recording nothing, when:

- the notice doesn't exist, wasn't addressed to the caller, or belongs to an organization the caller no longer belongs to (`NOT_FOUND`);
- it is a withdrawal (`CONFLICT`);
- its sender no longer belongs to the organization (`CONFLICT`).

#### Scenario: Answering

- **WHEN** Luis replies "Ok, espero" to Ana's notice
- **THEN** Ana's next take SHALL receive a reply from Luis, quoting her notice and carrying "Ok, espero"

#### Scenario: Not a recipient

- **WHEN** Marta replies to a notice Ana sent only to Luis
- **THEN** the request SHALL fail with `NOT_FOUND`

### Requirement: Notices about a resource

A notice MAY be about one resource the sender can use, named as the sender's agent sees it:

- an SSH server (`ssh_server`), its name or `<organization>/<group>/<server>`;
- an SSH server group (`ssh_group`), its name or `<organization>/<group>`;
- an API (`api`), its name or `<organization>/<api>`;
- a repository (`repository`), its slug.

The resource's audience is everyone who can use it:

- for an SSH server: its owner, and the members of every organization where a group of its owner's holding it is shared, while the owner is a member;
- for an SSH group or an API: its owner, and the members of every organization it is shared with, while the owner is a member;
- for a repository: its owner and the members of every organization it is shared with for editing, while the owner is a member; or, for a platform repository, every admin.

Sending a notice about a resource SHALL be refused:

- with `NOT_FOUND`, recording nothing, when the sender can't use a resource of that kind and name;
- with `BAD_REQUEST` when it also names an organization.

Its recipients SHALL be fixed when it is sent:

- without `to`, the whole audience but the sender;
- with `to`, the members of the audience it names, matched as for an organization. A name that matches no one or several SHALL be refused with `BAD_REQUEST`, listing the audience.

It belongs to no organization. It SHALL be taken like any other notice, except that the organization check is replaced by none: its recipients were fixed by their access when it was sent. Its answer and history SHALL show the resource's kind and name instead of an organization.

#### Scenario: Everyone who can use a server

- **WHEN** Luis owns the server `proxmox-1` in his group `infra`, shared with `acme` (Ana, Luis, Marta) and with `casa` (Luis, Pepe), and Ana sends a notice about `acme/infra/proxmox-1`
- **THEN** its recipients SHALL be Luis, Marta and Pepe

#### Scenario: A resource the sender can't use

- **WHEN** Ana sends a notice about the server `secreto`, which no group shared with her holds
- **THEN** the send SHALL fail with `NOT_FOUND` and nothing SHALL be stored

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

### Requirement: Notice window and level

A notice SHALL have a level:

- `info`, the default;
- `warning`;
- `urgent`.

It MAY have a window: a start (`startsAt`), an end (`endsAt`) or both, as date-times with a time zone. When it has an end, the end SHALL be its expiry, and `expiresInHours` SHALL be ignored. The send SHALL be refused with `BAD_REQUEST`, recording nothing, when:

- the end is not in the future, or more than 168 hours ahead;
- the start is not before the end;
- there is a start but no end, and the start is not before the expiry.

Replies and withdrawals SHALL have the level `info` and no window.

The agent's text SHALL show:

- the level of a `warning` or `urgent` notice, in capitals, before it;
- the window in UTC, and whether it starts later, is under way, or is over.

#### Scenario: A maintenance window

- **WHEN** Ana sends at 16:00 UTC a `warning` notice with the window 18:00 to 19:00 UTC
- **THEN** it SHALL expire at 19:00, and a take at 18:30 SHALL show it as `WARNING`, from 18:00 to 19:00 UTC, under way

#### Scenario: An end in the past

- **WHEN** Ana sends a notice whose `endsAt` has passed
- **THEN** the send SHALL fail with `BAD_REQUEST`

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

### Requirement: Notice conversations

A signed-in user SHALL be able to list their notice conversations of the last 30 days, from a browser session only (an API key SHALL be refused with `FORBIDDEN`), paginated with the most recently active first.

A conversation SHALL be a notice together with every reply and withdrawal that refers back to it, directly or through other replies, limited to the messages the user sent or that were addressed to them. When the notice a message refers to has left the history, the oldest message still in it SHALL start the conversation.

Each conversation SHALL carry its first message's organization or resource and whether it was sent to the whole organization or audience, and its messages oldest first. Each message SHALL carry:

- its kind, whether the user sent it, its sender's name, its level and window, its message, when it was sent, its expiry and when it was withdrawn (empty unless withdrawn);
- for a message the user sent, each recipient with their name, email and when they received it;
- for a message addressed to the user, when their agents received it (empty while not received).

Listing SHALL NOT mark any message as received.

#### Scenario: A notice and its reply together

- **WHEN** Ana sent Luis a notice and Luis replied to it
- **THEN** Ana's and Luis's lists SHALL each show one conversation with the notice and then the reply, the notice marked as sent by Ana and the reply by Luis

#### Scenario: Replies from several recipients

- **WHEN** Ana sent a notice to the whole organization, and Luis and Marta each replied
- **THEN** Ana's conversation SHALL hold the notice and both replies, and Luis's SHALL hold the notice and only his own reply

#### Scenario: A withdrawal joins its notice

- **WHEN** Ana withdrew a notice that Luis had received, with the reason "Era mañana"
- **THEN** Luis's conversation SHALL show the notice and then the withdrawal with that reason

#### Scenario: The latest activity first

- **WHEN** Luis replied today to a notice Ana sent a week ago, and Ana sent Marta a new notice yesterday
- **THEN** Ana's list SHALL show the conversation with Luis's reply before the one with Marta

#### Scenario: Not from an agent

- **WHEN** an agent lists conversations with an API key
- **THEN** the request SHALL fail with `FORBIDDEN`
