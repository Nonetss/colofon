## ADDED Requirements

### Requirement: Organizations page in the profile

The profile section SHALL provide an “Organizaciones” page at `/me/organizations`, listed in the profile sidebar for every signed-in user, that:
- lists the user's organizations with their name, slug, the user's role and member count, and an empty state with a button to create one;
- creates an organization in a form with its name and a slug suggested from the name;
- opens an organization to show its members (name, email, role, join date) and, with the actions the user's role allows: add a user picked from a searchable list, with a role, change a member's role, remove a member, rename and delete the organization (after a confirmation) and leave it (after a confirmation);
- hides the actions the user's role doesn't allow.

All copy SHALL be in Spanish. A request without a session SHALL be redirected to the login.

#### Scenario: Empty state

- **WHEN** a user with no organizations opens `/me/organizations`
- **THEN** the page SHALL explain that organizations let them share repositories with other people and offer to create one

#### Scenario: Member's view

- **WHEN** `luis`, a `member` of `equipo-docs`, opens it
- **THEN** he SHALL see its members and the action to leave it, and no action to add, change roles, remove members, rename or delete

#### Scenario: An owner adds someone

- **WHEN** an owner of `equipo-docs` opens it, picks the user `luis` and the role `member`
- **THEN** `luis` SHALL be a member of `equipo-docs` at once and SHALL read the repositories shared with it

### Requirement: Organization member roles

Each member SHALL have one of the roles `owner`, `admin` or `member` of the shared access-control module (`organization-access-control`). Owners and admins SHALL add members, change roles and remove members; members SHALL only read the organization and leave it. Only an owner SHALL rename, re-slug or delete the organization, grant or revoke the `owner` role, or remove an owner. An organization SHALL always keep at least one owner: removing, demoting or the leaving of its last owner SHALL answer `CONFLICT`. A forbidden action by a member of the organization SHALL answer `FORBIDDEN` and change nothing.

#### Scenario: Admin removes a member

- **WHEN** `marta`, an `admin` of `equipo-docs`, removes the `member` `luis`
- **THEN** `luis` SHALL no longer be a member of `equipo-docs`

#### Scenario: Admin tries to remove an owner

- **WHEN** `marta`, an `admin`, removes the owner `ana`
- **THEN** the backend SHALL answer `FORBIDDEN` and `ana` SHALL stay an owner

#### Scenario: Member tries to add someone

- **WHEN** `luis`, a `member`, adds `pablo`
- **THEN** the backend SHALL answer `FORBIDDEN` and add no member

#### Scenario: Last owner leaves

- **WHEN** `ana` is the only owner of `equipo-docs` and leaves it
- **THEN** the backend SHALL answer `CONFLICT` and she SHALL stay its owner

#### Scenario: Owner hands over ownership

- **WHEN** `ana` makes `marta` an `owner` and then leaves `equipo-docs`
- **THEN** `ana` SHALL no longer be a member and `marta` SHALL be its owner

### Requirement: Adding members directly

An owner or admin of an organization, or a user with the global `admin` role who is a member of it, SHALL list the users who are not its members, with name and email, ordered by name, cursor-paginated and optionally filtered by a name-or-email search of at least 2 characters, and SHALL add one of them at once with a role, with no invitation or acceptance. Only an owner or a global admin SHALL add an `owner`. Adding a member again SHALL answer `CONFLICT`, an unknown user `NOT_FOUND`, a caller who may not add SHALL get `FORBIDDEN`, and an organization the caller doesn't belong to `NOT_FOUND`. Both operations SHALL require a browser session.

#### Scenario: Adding someone

- **WHEN** `marta`, an `admin` of `equipo-docs`, searches `pab` and adds `pablo` as `member`
- **THEN** `pablo` SHALL be a `member` at once

#### Scenario: Admin adds an owner

- **WHEN** `marta`, an `admin` without the global `admin` role, adds `pablo` as `owner`
- **THEN** the backend SHALL answer `FORBIDDEN` and add no member

## MODIFIED Requirements

### Requirement: Own organizations procedures

The backend SHALL expose to every signed-in user procedures, separate from the admin-only ones of `organization-management`, to list the organizations the caller belongs to (each with its name, slug, the caller's role and its member count, ordered by name), read one of them (its members with name, email, role and join date, and the roles the caller may add someone with), create one, rename or re-slug one, delete one, and leave one. They SHALL act only on organizations the caller is a member of: any other id SHALL answer `NOT_FOUND`, for admins too. Requests without a session SHALL answer `UNAUTHORIZED`. The slug SHALL follow the rules of `organization-management` and be unique across all organizations; a slug in use SHALL answer `CONFLICT`. All user-facing error messages SHALL be in Spanish.

#### Scenario: Creating an organization

- **WHEN** `ana` creates the organization `Equipo docs` with the slug `equipo-docs`
- **THEN** it SHALL be stored, `ana` SHALL be its only member with the role `owner`, and it SHALL appear in her list with that role

#### Scenario: Organization the caller doesn't belong to

- **WHEN** `luis`, who is not a member of `equipo-docs`, reads, renames or deletes it
- **THEN** the backend SHALL answer `NOT_FOUND` and change nothing

#### Scenario: Duplicate slug

- **WHEN** `luis` creates an organization with the slug `equipo-docs`, which exists
- **THEN** the backend SHALL answer `CONFLICT` and store nothing

#### Scenario: A member reads the organization

- **WHEN** `luis`, a `member` of `equipo-docs`, reads it
- **THEN** he SHALL receive its members and no role he may add someone with

## REMOVED Requirements

### Requirement: Invitations by email

**Reason**: members are added directly.

**Migration**: add the person from the organization; pending invitations are no longer shown.

### Requirement: Organization roles

**Reason**: invitations are gone.

**Migration**: see "Organization member roles".

### Requirement: Organizations screen in the profile

**Reason**: invitations are gone.

**Migration**: see "Organizations page in the profile".
