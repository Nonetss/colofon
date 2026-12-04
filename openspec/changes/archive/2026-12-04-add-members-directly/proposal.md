## Why

Adding someone to an organization took an invitation by email: whoever added them had to find out their address, and they then had to sign in and accept it. On a self-hosted site among trusted people both steps are in the way.

## What Changes

- Owners and admins of an organization (and global admins in the ones they belong to) pick a user from a searchable list and add them at once, with a role.
- **BREAKING**: invitations are gone: sending, cancelling, listing, accepting and declining, in `v1.myOrganization` and `v1.organization`, and their screens. Pending ones are left in the database and no longer shown.

## Capabilities

### Modified Capabilities

- `organization-membership`: adding members directly replaces invitations.
- `organization-management`: no invitation operations.
- `live-updates`, `frontend-data-fetching`, `web-navigation`: no invitations.

## Impact

- `packages/api`: `v1/my-organization` (`listCandidates`, `addMember`), `v1/organization`.
- `apps/frontend`: `features/profile/organizations`.
- Owners and admins of an organization see the name and email of every user of the site.
- No database migration: the `invitation` table stays, as Better Auth's organization plugin owns it.
