## Context

An API's credential is turned into the headers and query parameters a call sets (`applicationOf`) synchronously, from what is stored. An OAuth2 client credentials grant needs a request first, whose answer expires.

## Decisions

- **Where the token is asked for.** `credential/oauth2.ts` asks for it with `send` (no redirect followed, 15 s budget, 64 KB answer) and returns a structured failure, written for the agent (`tokenFailureText`, English) or for the owner (`tokenFailureMessage`, Spanish, when the document's download fails).
- **When.** A prepared call keeps the decrypted credential and only the names of the headers and parameters it sets (`targetsOf`), which is what the checks before sending need. The token is asked for in `sendPreparedCall`, so an upload ticket asks for none and the upload asks when it sends.
- **Keeping it.** In memory, keyed by a SHA-256 of everything the credential is made of (so an edit asks for a new one and the APIs shared with members share it), with the pending request shared by concurrent calls. It is kept for `expires_in` minus 30 s, or minus a fifth of it when shorter, and a minute when the answer has no `expires_in`. The backend is a single instance, so nothing is stored.
- **401.** The call is sent once more with a new token; a second 401 is the result. Bodies are strings or the spooled file, so they can be sent twice.
- **The token URL guard.** `mergedSecret` keeps the stored client secret only when the token URL stays the stored one, compared as written. The form asks for the secret as soon as the URL field differs.
- **TLS.** The token request follows the API's `allowSelfSigned`, as its calls do.
- **Columns.** The client id reuses `username`; the output shows it as `clientId` and `username` stays the `basic` user.

## Risks

- A changed base URL still sends the access token (not the secret) to the new address, as it does every other kind's secret.
