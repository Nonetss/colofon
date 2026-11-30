## MODIFIED Requirements

### Requirement: Sending a notice

A signed-in user, from a browser session or with an API key, SHALL be able to send a notice to members of an organization they belong to. A notice SHALL have:

- a message of 1 to 2000 characters after trimming, kept as written;
- the organization, named by its slug; it MAY be omitted only when the sender belongs to exactly one organization, and SHALL be omitted for a notice about a resource (see "Notices about a resource");
- its recipients: either a list of members, each named by their email or their name (case-insensitive), or none, which addresses the whole organization;
- a lifetime in hours, from 1 to 168, 24 when omitted, unless the window has an end (see "Notice window and level");
- a level, and optionally a window.

The recipients SHALL be fixed when the notice is sent:

- for the whole organization, every member except the sender;
- for a list, the members it names, without the sender.

The sender SHALL never receive their own notice, unless the send asks to include them (`includeSelf`), which adds the sender as one more recipient so they can see how a notice arrives without a second account.

The send SHALL be refused, recording nothing, when:

- the sender belongs to no organization, or the slug names none they belong to (`NOT_FOUND`);
- the organization is omitted while the sender belongs to several (`BAD_REQUEST`, naming the sender's organizations by slug);
- a name or email matches no member of the organization, or matches more than one (`BAD_REQUEST`, naming each unmatched or ambiguous entry and listing the organization's members by name and email);
- after removing the sender there is no recipient left (`BAD_REQUEST`).

On success it SHALL answer the notice's id, its organization or resource, its expiry and the names of its recipients.

A send MAY be a dry run. A dry run SHALL apply the same validation and refusals, store nothing, and answer with no id, saying it was a dry run, with the recipients and the expiry the notice would have.

#### Scenario: Whole organization

- **WHEN** Ana, member of `acme` with Luis and Marta, sends "Voy a cambiar el DNS" to `acme` without recipients
- **THEN** the notice SHALL be stored with Luis and Marta as its recipients, not Ana, expiring 24 hours later

#### Scenario: Specific people

- **WHEN** Ana sends a notice to `acme` naming `luis@acme.test`
- **THEN** only Luis SHALL be its recipient

#### Scenario: Unknown recipient

- **WHEN** Ana sends a notice to `acme` naming `pepe`, who is not a member
- **THEN** the send SHALL fail with `BAD_REQUEST` naming `pepe` and listing the members of `acme`, and no notice SHALL be stored

#### Scenario: Organization not given

- **WHEN** Ana belongs to `acme` and `casa` and sends a notice without an organization
- **THEN** the send SHALL fail with `BAD_REQUEST` naming `acme` and `casa`

#### Scenario: Only the sender

- **WHEN** Ana is the only member of `solo` and sends a notice to `solo`
- **THEN** the send SHALL fail with `BAD_REQUEST`

#### Scenario: Dry run

- **WHEN** Ana sends a dry run to `acme` without recipients
- **THEN** the answer SHALL name Luis and Marta and say it was a dry run, and no notice SHALL be stored

#### Scenario: Trying it on oneself

- **WHEN** Ana, alone in `solo`, sends a notice to `solo` with `includeSelf`
- **THEN** the notice SHALL be stored with Ana as its only recipient, and her next take SHALL receive it
