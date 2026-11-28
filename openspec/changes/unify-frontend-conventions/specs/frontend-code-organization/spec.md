## MODIFIED Requirements

### Requirement: Semantic frontend naming

Frontend folders and files SHALL use kebab-case names that describe product
domains, use cases and stable component roles, and a component file SHALL be
named after its main export. Route-level React islands SHALL use the
`*-page.tsx` suffix, hooks SHALL use the `use*` convention, and static
renderer definitions SHALL use `.definition.ts` or `.definition.tsx`. Generic
positional names such as `main` and scope-only names such as `global` MUST be
replaced when a product-language name is available.

Names of the same kind SHALL follow one pattern:

- the island of a section page is prefixed with its section (`Admin…Page`,
  `Profile…Page`) and its slice, component names and surface identifier name
  the same thing;
- a query hook that lists is `use<Entities>List` and a mutation hook is
  `use<Entity><Action>`, one hook per mutation;
- a dialog is `<Entity>FormDialog` when it creates or edits through one form
  and `<Entity><Action>Dialog` otherwise;
- things that belong to the signed-in user are prefixed `My`, matching the API;
- an icon resolved from the icon registry is bound to `<Meaning>Icon`, after
  its registry key.

#### Scenario: A default resource route is named

- **WHEN** a route lists or summarizes the resources in a domain
- **THEN** its slice SHALL use a semantic name such as `overview` and its root
  React island SHALL use a `*-page.tsx` filename rather than `main`

#### Scenario: A route island is split from its surface

- **WHEN** a route-level React island needs a runtime provider around its actual
  surface
- **THEN** the `*-page.tsx` file SHALL contain only that boundary component and
  the surface, page frame included, SHALL live in a sibling `*-content.tsx`
  exporting `<Name>Content`

#### Scenario: Application shell code is organized

- **WHEN** components own authenticated navigation, guest navigation or the
  global application frame
- **THEN** they SHALL belong to an `app-shell` domain or one of its semantic
  slices rather than a feature named `global`

#### Scenario: A section page is added

- **WHEN** a developer adds a page to the admin or profile section
- **THEN** its slice, island, content component and surface identifier SHALL
  name the same thing, with the section as the island and identifier prefix

#### Scenario: A mutation is added

- **WHEN** a feature adds a hook that writes an entity
- **THEN** it SHALL be named `use<Entity><Action>` and exported on its own
  rather than inside an object of several mutations
