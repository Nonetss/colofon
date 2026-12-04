## MODIFIED Requirements

### Requirement: Admin-only organization access

The system SHALL restrict every organization-management operation (organizations, members, teams, and team members) to users holding the `admin` role, through the `adminSessionProcedure` builder that rejects unauthenticated requests as `UNAUTHORIZED` and non-admin requests as `FORBIDDEN`. Access SHALL NOT depend on the acting admin's membership or role within the target organization. Those operations SHALL also require a session created by signing in: a request with an `x-api-key` header, an admin's included, SHALL be refused as `FORBIDDEN`.

#### Scenario: Admin manages an organization they do not belong to

- **WHEN** a user with the `admin` role calls an organization-management procedure for an organization they are not a member of
- **THEN** the system SHALL allow the operation

#### Scenario: Non-admin attempts organization management

- **WHEN** an authenticated user without the `admin` role calls an organization-management procedure
- **THEN** the system SHALL reject it as `FORBIDDEN`

#### Scenario: Unauthenticated request

- **WHEN** a request without an authenticated user calls an organization-management procedure
- **THEN** the system SHALL reject it as `UNAUTHORIZED`

### Requirement: Organization CRUD

The system SHALL allow an admin to list every organization in the system with its member and team counts, fetch a single organization's full detail (members and teams), create an organization (name and a unique, lowercase-and-hyphen slug), rename or re-slug it, and delete it.

#### Scenario: Listing organizations includes counts

- **WHEN** an admin lists organizations
- **THEN** each entry SHALL include its current member count and team count

#### Scenario: Creating with a duplicate slug

- **WHEN** an admin creates an organization whose slug already exists
- **THEN** the system SHALL reject the request as a conflict

#### Scenario: Deleting an organization

- **WHEN** an admin deletes an organization
- **THEN** the system SHALL remove the organization along with its members, teams and the shares of repositories and secrets with it

## REMOVED Requirements

### Requirement: Organization invitations

**Reason**: members are added directly.

**Migration**: `v1.organization.addMember`.
