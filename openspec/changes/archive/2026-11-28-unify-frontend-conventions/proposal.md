## Why

A review of `apps/frontend` (2026-11-28) found that the layers and folders are sound, but things of the same kind are named and assembled in different ways, two pairs of screens repeat their code, and some pages render a `<main>` inside another. Each new feature copies whichever neighbour it happens to read, `hosted-mcp-servers` included, so the drift grows.

**This change starts only after `hosted-mcp-servers` is implemented and committed**, and it covers the frontend code that change adds.

## What Changes

- **Fixes**: one `<main>` on every `/admin` page and on `/me/repositories` and `/me/organizations`; remove the surface identifier `config-api-keys`, which has no surface; merge the two copies of the hosted-repositories query; stop a component from importing a type out of another slice's internals.
- **One naming standard**, written into the `stack` skill and applied: data hooks, dialogs, route islands, surface identifiers, slice names, `My*` for the signed-in user's own things, a file named after its main export, and one alias per icon.
- **One place for the page frame**: the `*-content.tsx` renders it, the `*-page.tsx` only mounts providers.
- **Less repeated code**: the shared parts of the two repository forms move to `features/content-repositories/manage`; the API key name helper has one owner.
- **Profile secrets, API keys and MCP servers use the shared loading, error and empty states.** This is the only change a user can see.
- **Code style**: remove casts, non-literal `??` defaults and inline ternaries from the frontend code that routes actually use.
- No URL, API call, permission, stored browser key or copy text changes.
- No file is deleted for being unused. The foundation code that no route reaches (comments, entity icons, resource filters, IP and CIDR inputs, several `components/ui` primitives) stays as it is.

## Capabilities

### New Capabilities

None.

### Modified Capabilities
- `frontend-code-organization`: the naming requirement gains the rules for hooks, dialogs, route islands, surface identifiers and file names, and fixes where the page frame lives.
- `frontend-component-system`: a resource view can render without its own page shell when the page frames it together with other sections.

## Impact

- **Frontend only**: `apps/frontend/src` and its tests in `apps/frontend/tests/unit/`. No change in `packages/`, `apps/backend` or `apps/mcp-runner`, and no database or env change.
- **Conventions**: `.agents/skills/stack/references/frontend/feature-structure.md` and `navigation-and-layouts.md`, plus any reference that cites a renamed path.
- **Depends on** `hosted-mcp-servers`: it adds a surface, a route and a slice, and reuses `sharing-field.tsx`, which this change covers too.
- **Merge risk**: many files are renamed, so nobody else should be editing `apps/frontend` while this is applied.
