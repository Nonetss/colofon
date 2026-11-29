## ADDED Requirements

### Requirement: Upload tool

While the APIs are on, the MCP SHALL serve an `api_upload` tool that takes `api_call`'s `address`, `operation`, `path`, `query` and `headers`, and no body. It SHALL apply `api_call`'s checks, refusing with a tool error an operation whose method is `GET`, `HEAD` or `OPTIONS`, and a `content-type` header. It SHALL send nothing to the API. It SHALL return the upload address (`<origin>/mcp/upload`), a ticket, how long it lasts, the operation's request media types and a `curl` command for them. A name taken from the API's document SHALL appear in that command only when it holds no character a shell reads. The tool SHALL be declared like `api_call`.

#### Scenario: A multipart operation

- **WHEN** an agent calls `api_upload` on an operation whose body is `multipart/form-data` with a binary field `file`
- **THEN** the result SHALL hold a ticket and a `curl` command with `-F` for `file`

#### Scenario: Write not allowed

- **WHEN** an agent calls `api_upload` for a writing operation of a read-only API
- **THEN** the result SHALL be `api_call`'s refusal, and no ticket SHALL be issued

#### Scenario: A hostile field name

- **WHEN** the document names a body field `x'; rm -rf ~; '`
- **THEN** the command SHALL show a placeholder instead of that name

### Requirement: Upload tickets

A ticket SHALL be unguessable, last 5 minutes, work once, and be bound to its user, API, operation and parameters. A user SHALL hold at most 20 pending tickets; asking for another SHALL drop the oldest. The ticket SHALL travel in the `x-upload-ticket` header and SHALL NOT be logged.

#### Scenario: Used twice

- **WHEN** a ticket is sent a second time, whatever happened the first
- **THEN** the answer SHALL be `401` and nothing SHALL be sent to the API

### Requirement: Uploading a body

`POST` or `PUT` on `/mcp/upload` with a valid ticket SHALL send the received bytes unchanged, with their `content-type`, to the request `api_call` would build for the ticket, with the operation's method and the API's credential. No other header of the upload SHALL be forwarded. It SHALL resolve the API again and apply the checks again. The response SHALL be `200` with the API's response as `api_call` writes it, masked, whatever the API's status. The request SHALL follow no redirect, have a 4-minute budget, and record the API's last use.

It SHALL refuse, sending nothing to the API: without a valid ticket (`401`); when a check no longer passes (`403`); without a body or a `content-type` (`400`); when the operation declares request media types and the `content-type` matches none (`415`); when the body is over 100 MB (`413`). A failure to reach the API SHALL answer `502` with its masked reason.

#### Scenario: Uploading a PDF

- **WHEN** the agent runs the command with its file
- **THEN** the API SHALL receive the multipart body byte for byte with its key, and the agent SHALL read the response with the key masked

#### Scenario: Writing turned off in between

- **WHEN** the owner turns writing off after the ticket was issued
- **THEN** the upload SHALL answer `403` and send nothing
