## Context

Calls go through `send` (shared with `request`) and documents through `downloadDocument`, both with Bun's `fetch`, which verifies certificates.

## Goals / Non-Goals

**Goals:** let an owner reach their own service whose certificate can't be verified.

**Non-Goals:** certificate pinning, custom authorities, the `request` tool.

## Decisions

- **Per API, off by default**, never a server-wide switch: only the service that needs it loses verification.
- **Skip verification altogether** (`tls.rejectUnauthorized: false`) rather than accept only self-signed ones: Bun gives no reliable middle ground, and an incomplete chain is the common case too.
- **No keep-alive for those requests**, so an unverified connection is never reused by a request that must verify.
- **A download skips verification only on the spec URL's own origin**, so a redirect elsewhere is verified.

## Risks / Trade-offs

- The key can be read by whoever intercepts the connection → the form says so, and it is the owner's choice. Members calling a shared API use the owner's setting.
