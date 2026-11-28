## ADDED Requirements

### Requirement: Editing lock of a user's repository

The owner SHALL lock and unlock editing through the MCP (`content-mcp-editing`) of each of their repositories, from a browser session only: a request with an API key SHALL answer `FORBIDDEN`, and another user's repository `NOT_FOUND`. A new repository SHALL be unlocked, and no create or edit procedure SHALL set the lock. With an API key, deleting a locked repository or changing its URL SHALL answer `FORBIDDEN`. The repositories screen SHALL offer the lock in the repository form as “Permitir editar desde el MCP”, on by default, and the card of a locked repository SHALL say so. All copy SHALL be in Spanish.

#### Scenario: Locking from the web

- **WHEN** `ana` turns off “Permitir editar desde el MCP” for `apuntes` and saves
- **THEN** the card SHALL say that editing is off and no one SHALL edit `apuntes` through the MCP

#### Scenario: Unlocking with an API key

- **WHEN** a request with `ana`'s API key unlocks `apuntes`
- **THEN** the backend SHALL answer `FORBIDDEN` and it SHALL stay locked

#### Scenario: Deleting a locked repository with an API key

- **WHEN** a request with `ana`'s API key deletes the locked `apuntes`
- **THEN** the backend SHALL answer `FORBIDDEN` and keep it
