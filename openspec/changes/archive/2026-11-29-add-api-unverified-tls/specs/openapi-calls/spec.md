## ADDED Requirements

### Requirement: Calls to unverified certificates

`api_call` and uploads of an API with `allowSelfSigned` SHALL NOT verify its certificate, for the owner and for members it is shared with. `api_save` SHALL take `allowSelfSigned`, and `apis` and `api_save` SHALL say when an API's certificate is not verified.

#### Scenario: A member calls it

- **WHEN** a member calls a shared API whose owner turned `allowSelfSigned` on
- **THEN** the call SHALL be sent without verifying the certificate
