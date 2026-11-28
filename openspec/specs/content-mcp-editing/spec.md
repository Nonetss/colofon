# content-mcp-editing Specification

## Purpose
Lets an agent edit a content repository's documentation through the MCP and publish it to its git branch, with permissions the repository's owner controls and every commit attributed to the person.

## Requirements

### Requirement: Who may edit a repository

The backend SHALL let a user edit a repository through the MCP, and the procedures behind it, when the repository is not locked and: the user owns it; or it is a platform repository and the user is an admin; or it is shared with edit permission with an organization where both the user and the owner are members. A repository SHALL be unlocked by default. A user who cannot read the repository SHALL get `NOT_FOUND`; one who reads it but may not edit it SHALL get `FORBIDDEN` with a message that says why. Reading source files SHALL need the same permission as committing. Requests without a session or API key SHALL answer `UNAUTHORIZED`.

#### Scenario: Owner

- **WHEN** `ana`'s agent commits to her repository `apuntes`
- **THEN** the commit SHALL be made

#### Scenario: Member with edit permission

- **WHEN** `apuntes` is shared with `equipo-docs` with edit permission and `luis`, a member, commits to it
- **THEN** the commit SHALL be made

#### Scenario: Read-only member

- **WHEN** `apuntes` is shared with `equipo-docs` as read-only and `luis` reads its source files
- **THEN** the backend SHALL answer `FORBIDDEN`, and `luis` SHALL still read its pages

#### Scenario: Two organizations

- **WHEN** `apuntes` is shared with `equipo-docs` as read-only and with `acme` with edit permission, and `luis` is a member of both
- **THEN** `luis` SHALL be able to edit it

#### Scenario: Platform repository

- **WHEN** a user without the `admin` role commits to the platform repository `manual`
- **THEN** the backend SHALL answer `FORBIDDEN`

#### Scenario: Not readable

- **WHEN** an admin commits to `apuntes`, which belongs to `ana` and is not shared with them
- **THEN** the backend SHALL answer `NOT_FOUND`

### Requirement: Locked repositories

A locked repository SHALL NOT be edited through the MCP by anyone, its owner and admins included. The lock SHALL also cover every other repository of the same owner, and every repository checked against a locked platform one, whose git remote is the same: the same host, port and path, ignoring case, credentials, a trailing slash and `.git`. An external repository whose URL points at the platform's own git endpoint SHALL NOT be editable. The lock SHALL only be set and removed from a browser session.

#### Scenario: Owner of a locked repository

- **WHEN** `ana` locks `apuntes` and her agent commits to it
- **THEN** the backend SHALL answer `FORBIDDEN` saying the repository is locked, and nothing SHALL be pushed

#### Scenario: Added again

- **WHEN** `ana` locks `apuntes`, her agent adds the same git URL as `apuntes-2` and commits to `apuntes-2`
- **THEN** the backend SHALL answer `FORBIDDEN`

#### Scenario: The platform's own git URL

- **WHEN** a user adds `<platform origin>/git/manual.git` as an external repository and commits to it
- **THEN** the backend SHALL answer `FORBIDDEN`

### Requirement: Reading source files

The backend SHALL list the content files of a repository's content folder on its branch, and return the text of the ones asked for (at most 20 per call), each exactly as the branch holds it, together with the branch's head commit. Content files are `doc.config.yaml`, `menu.yaml`, `questions.md`, `AGENTS.md`, `CLAUDE.md` and everything under `docs/`, `catalog/`, `diagrams/`, `styles/` and `skills/`, with no path segment starting with a dot. Any other path SHALL answer `BAD_REQUEST`; a missing one `NOT_FOUND`. A binary file or one over 512 KiB SHALL be named as such without its content. Both SHALL read the remote at the time of the call and change no stored data. A `ref` that is not a branch SHALL answer `CONFLICT`; a branch without commits SHALL list nothing and have no head.

#### Scenario: Source of a page

- **WHEN** the agent reads `docs/red/dns.mdx` of `acme`
- **THEN** it SHALL get the file's MDX with its header, and the head commit of the branch

#### Scenario: Code outside the content

- **WHEN** the content folder of `proyecto` is `docs` and the agent reads `../src/index.ts`, or `src/index.ts`
- **THEN** the backend SHALL answer `BAD_REQUEST`

#### Scenario: Ref that is a tag

- **WHEN** the `ref` of `acme` is the tag `v1.0.0`
- **THEN** listing its files SHALL answer `CONFLICT` saying only a branch can be edited

### Requirement: Committing changes

The backend SHALL apply a list of 1 to 50 changes to a repository's content folder as one commit on its branch and push it with the repository's own git login. A change SHALL write a file's whole text, replace one exact text that occurs once in it, or delete a file. Writes SHALL be limited to content files other than `AGENTS.md` and `CLAUDE.md`, of at most 512 KiB of text each, and never through a symbolic link. The call SHALL carry the head commit the files were read at (none for a branch without commits). The push SHALL never be forced. All changes SHALL be applied or none: a refused path, a text to replace that is missing or repeated, a missing file to delete, or a call that changes nothing SHALL answer `BAD_REQUEST`; a branch that moved since `base` SHALL answer `CONFLICT` saying to read again; a push the remote rejects SHALL answer `BAD_GATEWAY` with git's message without credentials, saying the saved token may lack write access, or, for an external repository without a login, that it has none and being public only lets it be read. A user who is neither the owner nor, for a platform repository, an admin SHALL only commit to a content folder that already holds `doc.config.yaml`. The git remote of a user's external repository SHALL pass the same checks as for a sync.

#### Scenario: Editing a page

- **WHEN** the agent replaces a sentence of `docs/red/dns.mdx` with the head it read
- **THEN** one commit SHALL be on the branch of the remote with that change only

#### Scenario: Branch moved

- **WHEN** someone pushes to the branch after the agent read it and the agent commits with the old head
- **THEN** the backend SHALL answer `CONFLICT` and push nothing

#### Scenario: A workflow file

- **WHEN** the agent writes `.github/workflows/ci.yml`
- **THEN** the backend SHALL answer `BAD_REQUEST` and push nothing

#### Scenario: One bad change among several

- **WHEN** a call writes a valid page and replaces a text that does not exist
- **THEN** the backend SHALL answer `BAD_REQUEST` and push nothing

#### Scenario: Member pointing the folder elsewhere

- **WHEN** a member with edit permission commits to a content folder without `doc.config.yaml`
- **THEN** the backend SHALL answer `FORBIDDEN`

#### Scenario: Read-only token

- **WHEN** the repository's token has read access only
- **THEN** the backend SHALL answer `BAD_GATEWAY`, and no token SHALL appear in the message

#### Scenario: Public repository without a credential

- **WHEN** `apuntes` is a public external repository with no credential and the agent commits to it
- **THEN** the backend SHALL answer `BAD_GATEWAY` saying it needs a credential with write access

### Requirement: Validation before publishing

Before committing, the backend SHALL validate the content with the changes applied. A commit that leaves the site's declarations invalid, when they were valid before or the folder had no content, SHALL answer `BAD_REQUEST` with the problems and push nothing. Problems of pages, entities, diagrams, styles and skills that the changes introduce SHALL be returned with the successful result, without stopping the commit.

#### Scenario: Broken configuration

- **WHEN** a commit writes a `doc.config.yaml` that does not validate over a valid one
- **THEN** the backend SHALL answer `BAD_REQUEST` naming the problem, and push nothing

#### Scenario: Broken link

- **WHEN** a commit adds a link to a page that does not exist
- **THEN** the commit SHALL be pushed and the result SHALL name that problem

### Requirement: Attribution

The commit's author and committer SHALL be the calling user's name and email on the platform, and its message SHALL end with the trailer `Edited-by: <name> <<email>>`. Any `Edited-by:` line in the message sent SHALL be removed first.

#### Scenario: Member's commit

- **WHEN** `luis` commits to `ana`'s repository with the message `docs: actualizar DNS`
- **THEN** the commit's author SHALL be `luis`, its message SHALL end with `Edited-by:` and `luis`'s name and email, and the push SHALL use the repository's login

#### Scenario: Forged trailer

- **WHEN** the message sent holds `Edited-by: Ana <ana@example.com>` and `luis` is the caller
- **THEN** the only `Edited-by:` line SHALL name `luis`

### Requirement: The site shows the change

After a successful push the backend SHALL sync the repository and answer with the new commit, the result of that sync and the new problems. A sync that fails SHALL NOT turn the call into a failure: the result SHALL say the commit is pushed and why the sync failed.

#### Scenario: Published

- **WHEN** a commit is pushed
- **THEN** by the time the call answers, the reader SHALL serve the new content

### Requirement: Editing tools

The MCP SHALL serve to every user `list_files` (a repository slug), `read_files` (a slug and paths) and `commit_files` (a slug, the head read, a message and the changes), which SHALL act through the procedures above as the caller. Each refusal SHALL be a tool error result with the reason and what to do next. `list_files` and `read_files` SHALL be annotated read-only, idempotent and open-world; `commit_files` as not read-only, destructive, not idempotent and open-world. Their descriptions SHALL say to commit only when the user asks for a change.

#### Scenario: Round trip

- **WHEN** the agent calls `list_files`, `read_files` and then `commit_files` with the head those returned
- **THEN** the result SHALL give the new commit and the address of the repository on the public origin

#### Scenario: Locked

- **WHEN** the agent calls `list_files` on a locked repository
- **THEN** the result SHALL be marked as an error saying editing is turned off for it
