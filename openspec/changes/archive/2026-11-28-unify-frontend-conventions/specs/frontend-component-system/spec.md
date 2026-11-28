## MODIFIED Requirements

### Requirement: Typed declarative resource views

The frontend SHALL provide a typed resource-view composition API that owns the
standard page shell, surface hero, spacing, optional filters and query-result
region. A feature SHALL provide a static definition and a typed runtime view
model rather than recreating structural wrappers owned by that API. A page that
shows other sections beside the resource view SHALL be able to supply the page
shell itself, around the view and those sections, so the route still renders a
single `<main>`.

#### Scenario: A conventional resource overview renders

- **WHEN** a feature supplies a valid resource definition and runtime view model
- **THEN** the shared view SHALL render the standard shell, hero, filters and
  result region with the design-system layout

#### Scenario: A feature needs dynamic behavior

- **WHEN** a resource action depends on permissions, local state or a mutation
- **THEN** the feature hook SHALL supply that behavior through a typed action or
  leaf renderer without transferring data-fetching ownership to the shared view

#### Scenario: A feature has a specialized result layout

- **WHEN** grouped or disclosure content cannot be represented by the standard
  entity list without feature-specific options
- **THEN** the resource view SHALL accept a named typed result renderer while
  continuing to own the page shell, hero and state regions

#### Scenario: A page has sections beside the resource view

- **WHEN** a page renders other sections together with a resource view and
  supplies its own page shell
- **THEN** the view SHALL render its hero, filters and result region without a
  shell of its own
