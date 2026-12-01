## ADDED Requirements

### Requirement: OAuth2 access tokens

A call (`api_call`, or the body an `api_upload` ticket sends) of an API with an `oauth2` credential, and its document's download when it carries the credential, SHALL send the API's access token as `Authorization: Bearer <token>`. The platform SHALL ask for it with a `POST` to the credential's token URL carrying `grant_type=client_credentials`, the scope when there is one and the client as its `clientAuth` says, SHALL follow no redirect from it, SHALL give up after 15 seconds and SHALL verify its certificate unless the API accepts unverified ones. Issuing an upload ticket SHALL ask for no token.

The token SHALL be kept, in the backend's memory only, until 30 seconds before its `expires_in` (or a fifth of it, when that is shorter), or one minute when the answer has no `expires_in`; calls in the meantime SHALL reuse it, concurrent calls SHALL share one request, and an edited credential SHALL ask for its own. When the API answers 401, the platform SHALL ask for a new token and send the request once more; a second 401 SHALL be the result.

When no token can be had (the token URL can't be reached, redirects, refuses the client, answers without an `access_token`, or gives a token that isn't `bearer`), the call SHALL NOT be sent and SHALL be refused saying why, with the OAuth2 `error` and `error_description` when the token URL gave them. The access tokens and the client secret SHALL be masked as `[credential:<api>]` in everything a call returns, and SHALL NOT appear in any refusal or log line.

#### Scenario: Token asked for and kept

- **WHEN** an agent calls `keycloak` twice within its token's lifetime
- **THEN** the platform SHALL ask the token URL once and send both calls with that token

#### Scenario: Expired token

- **WHEN** `keycloak` answers 401 to a call because its token expired early
- **THEN** the platform SHALL ask for a new token and send the call once more with it

#### Scenario: Client refused

- **WHEN** the token URL answers 401 with `{"error": "unauthorized_client"}`
- **THEN** the call SHALL NOT be sent, and the refusal SHALL say the token URL refused the client credentials with `unauthorized_client`, without the client secret

#### Scenario: Token URL redirects

- **WHEN** the token URL answers a redirect
- **THEN** the redirect SHALL NOT be followed and the call SHALL be refused saying so
