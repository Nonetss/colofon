## Decisions

- **One rule, applied where the scope is read.** `normalizedScope` turns `personal` off for any list of organizations. `scopeFromMetadata` applies it, so stored keys are narrowed without a data migration, and `checkedScope` applies it when storing.
- **Silently normalized, not refused.** A client asking for both gets a key without personal resources instead of a `BAD_REQUEST`.
- **Editing facts take the viewer.** `editingFactsOf` reads `ownerEdits` from the viewer's `personal` flag and limits the edit shares to the viewer's organizations.

## Risks / Trade-offs

- [A stored key with organizations and personal resources loses the latter on deploy] → intended; a key that needs them must reach every organization.
