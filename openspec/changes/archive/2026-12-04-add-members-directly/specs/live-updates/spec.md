## ADDED Requirements

### Requirement: Organization changes reach whoever they touch

A change to an organization SHALL publish `organizations` to every member before and after the change. A change of membership (being added, leaving, being removed, the organization deleted) SHALL also publish `ssh`, `apis`, `secrets`, `repositories` and `mcp-servers` to those same users, since what they can use changes with it.

#### Scenario: A member leaves

- **WHEN** Luis leaves `acme`
- **THEN** Luis, Ana and Marta SHALL receive `changed` with `organizations` and the resource topics

#### Scenario: Being added

- **WHEN** Ana adds Pepe to `acme`
- **THEN** Pepe and the members of `acme` SHALL receive `organizations` and what membership changes

## REMOVED Requirements

### Requirement: Organization changes reach their members

**Reason**: invitations are gone.

**Migration**: see "Organization changes reach whoever they touch".
