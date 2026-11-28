## MODIFIED Requirements

### Requirement: Credential picker and dialog

The repository form SHALL let the user choose, for the URL's host, one of their saved credentials or none, in a select, and SHALL offer an “Añadir credencial” button that opens a dialog to save a new one (server, username and masked token, the server starting as the URL's host) and selects it once saved. Typing a URL whose host has a saved credential SHALL preselect it (the one the repository uses, else the most recently saved). While the feature is off the form SHALL offer the username and token only, to be put in the URL as typed. The profile's “Repositorios” page SHALL list the user's credentials by host and username, with an “Añadir credencial” button that opens the same dialog, and replace-token and delete actions, a delete refused while in use being disabled. The copy SHALL describe the token as created in the user's own git server with read access, and write access to edit through the MCP, naming no git product. All copy SHALL be in Spanish.

#### Scenario: Second repository on the same server

- **WHEN** a user who saved a credential for `git.example.com` types the URL of another repository on that host
- **THEN** the form SHALL preselect the credential and ask for no username or token

#### Scenario: Saving a credential from the form

- **WHEN** a user presses “Añadir credencial” in the form, fills the dialog and saves
- **THEN** the credential SHALL be saved and selected in the form

#### Scenario: Saving a credential from the page

- **WHEN** a user presses “Añadir credencial” on the repositories page and saves
- **THEN** it SHALL appear in the credentials list

#### Scenario: Feature off

- **WHEN** the platform has no encryption key and the user enters a username and a token
- **THEN** the form SHALL send the URL with those credentials inside it
