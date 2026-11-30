## ADDED Requirements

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

## MODIFIED Requirements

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
